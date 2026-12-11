import type { AuthCfg } from './auth.js';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fstatic from '@fastify/static';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { COLLECTIONS, type Collection, type Me, type Role } from '@vantage/shared';
import { Store, WriteError } from './store.js';
import { SqlitePersistence } from './persist-sqlite.js';
import { reconcileLinks } from './links.js';
import { checkRecord } from '@vantage/shared/schema';
import { roleOf } from './auth.js';
import { Users } from './users.js';
import { seed } from './seed.js';
import { ensureSkills, type AiCfg } from './ai.js';
import { jiraOn, type JiraCfg } from './jira.js';
import type { Ctx } from './routes/context.js';
import { registerAi } from './routes/ai.js';
import { registerPlanning } from './routes/planning.js';
import { registerExports } from './routes/exports.js';
import { registerJira } from './routes/jira.js';
import { registerAccounts } from './routes/accounts.js';
import { registerRecords } from './routes/records.js';
import { registerProposals } from './routes/proposals.js';
import { registerAdmin } from './routes/admin.js';
import { BODY_LIMIT, registerHttpBasics } from './http.js';

export { VERSION } from './version.js';
import { VERSION } from './version.js';
export interface Cfg extends AuthCfg {
  dataDir: string;
  webDir?: string;
  seed: 'sample' | 'none';
  secureCookie: boolean;
  ai?: AiCfg;
  jira?: JiraCfg;
  jiraSyncMinutes?: number;
  authMode?: 'open' | 'accounts';
  adminEmail?: string;
  /** pino log level; unset = no request log (tests) */
  logLevel?: string;
  /** sqlite (default) or json (one file, for small setups) */
  storage?: 'sqlite' | 'json';
  /** daily snapshots kept */
  snapshotKeep?: number;
  /** a second volume that receives a copy of every snapshot */
  backupCopyDir?: string;
  /** bearer token for /metrics; unset = /metrics is off */
  metricsToken?: string;
}

/** who is asking and what they may do: from the session (accounts mode) or the admin cookie and the name header (open mode) */
function requestAuth(cfg: Cfg) {
  const accounts = cfg.authMode === 'accounts';
  const users = accounts ? new Users(cfg.dataDir) : null;
  if (users) users.bootstrap(cfg.adminEmail || '', cfg.adminHash);
  const userOf = (r: FastifyRequest) => users?.fromToken(r.cookies.vantage_session, cfg.secret);
  const role = (r: FastifyRequest): Role =>
    accounts ? userOf(r)?.role || 'reader' : roleOf(r.cookies.vantage_admin, cfg);
  const who = (r: FastifyRequest) => {
    if (accounts) return userOf(r)?.name || '';
    const h = r.headers['x-vantage-name'];
    try {
      return decodeURIComponent(String(h || ''))
        .trim()
        .slice(0, 80);
    } catch {
      return '';
    }
  };
  /** every write: a writer role and a name for the log */
  const writer = (r: FastifyRequest, admin = false) => {
    const ro = role(r);
    if (admin ? ro !== 'admin' : ro === 'reader') throw new WriteError(403, admin ? 'Admin only' : 'Read-only access');
    const n = who(r);
    if (!n) throw new WriteError(400, 'Give your name before the first change; it goes into the log.');
    return ro === 'admin' ? `${n} (admin)` : n;
  };
  return { accounts, users, userOf, role, who, writer };
}

/** a running server's housekeeping: a snapshot twice a day */
function startDailySnapshots(store: Store) {
  const run = () => store.dailySnapshot().catch(e => console.error('[vantage] snapshot failed:', e));
  const daily = setInterval(run, 3600e3);
  daily.unref();
  run();
  return () => clearInterval(daily);
}

export async function build(cfg: Cfg) {
  const store = new Store(cfg.dataDir, {
    persistence: cfg.storage === 'json' ? undefined : new SqlitePersistence(cfg.dataDir),
    validate: checkRecord,
    keepDaily: cfg.snapshotKeep,
    copyDir: cfg.backupCopyDir,
    afterWrite: reconcileLinks,
  });
  if (store.isEmpty() && cfg.seed === 'sample') seed(store);
  ensureSkills(store);
  const ai: AiCfg = cfg.ai || { provider: 'off', key: '', model: '', baseUrl: '' };
  const jc: JiraCfg = cfg.jira || { base: '', email: '', token: '', project: '', issueType: 'Epic' };
  const app = Fastify({
    bodyLimit: BODY_LIMIT,
    logger: cfg.logLevel
      ? {
          level: cfg.logLevel,
          redact: ['req.headers.cookie', 'req.headers.authorization', 'req.headers["x-vantage-name"]'],
        }
      : false,
  });
  await app.register(cookie);
  await registerHttpBasics(app, store, cfg.metricsToken);
  const { accounts, users, userOf, role, who, writer } = requestAuth(cfg);
  /* accounts mode: nothing but sign-in is reachable without a session */
  if (accounts)
    app.addHook('onRequest', async (r, rep) => {
      const u = r.url.split('?')[0];
      if (u.startsWith('/api/') && !['/api/me', '/api/login', '/api/logout'].includes(u) && !userOf(r))
        return rep.code(401).send({ error: 'Sign in first.' });
    });
  const isCol = (c: string): c is Collection => (COLLECTIONS as readonly string[]).includes(c);
  const ctx: Ctx = { app, store, cfg, ai, jc, users, userOf, role, who, writer, isCol };
  app.setErrorHandler((e: Error, _r, rep: FastifyReply) => {
    if (e instanceof WriteError)
      return rep.code(e.status).send({ error: e.message, conflicts: e.conflicts, current: e.current });
    const st = (e as { statusCode?: number }).statusCode;
    if (!st || st >= 500) _r.log.error(e);
    return rep.code(st && st < 500 ? st : 500).send({ error: st && st < 500 ? e.message : 'Server error' });
  });

  app.get('/api/me', async r => {
    const u = userOf(r);
    return {
      role: role(r),
      name: who(r),
      writeAccess: cfg.writeAccess,
      version: VERSION,
      ai: ai.provider !== 'off' && (!!ai.key || ai.provider === 'mock'),
      jira: jiraOn(jc),
      auth: accounts ? 'accounts' : 'open',
      signedIn: accounts ? !!u : undefined,
      email: u?.email,
      mustChange: u?.mustChange || undefined,
    } satisfies Me;
  });
  registerAi(ctx);
  registerPlanning(ctx);
  registerExports(ctx);
  registerJira(ctx);
  registerAccounts(ctx);
  registerRecords(ctx);
  registerProposals(ctx);
  registerAdmin(ctx);
  if (cfg.webDir && existsSync(cfg.webDir)) {
    await app.register(fstatic, { root: path.resolve(cfg.webDir), wildcard: false });
    app.setNotFoundHandler((r, rep) =>
      r.url.startsWith('/api/') ? rep.code(404).send({ error: 'not found' }) : rep.sendFile('index.html'),
    );
  }
  const stopDaily = startDailySnapshots(store);
  app.addHook('onClose', async () => {
    stopDaily();
    await store.close();
  });
  return { app, store };
}
