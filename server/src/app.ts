import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fstatic from '@fastify/static';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { COLLECTIONS, type Collection, type Me, type Patch, type Proposal, type Role } from '@vantage/shared';
import { Store, WriteError } from './store.js';
import { adminToken, checkPassword, roleOf, type AuthCfg } from './auth.js';
import { Users } from './users.js';
import { seed } from './seed.js';
import { buildTask, callModel, ensureSkills, improvePrompt, parseJson, type AiCfg } from './ai.js';
import { conceptHtml, executiveHtml, integrity, integrityCsv } from './export.js';
import { FORMAT, checkImport } from './portability.js';
import { jiraExport, jiraOn, jiraResolve, jiraSync, startJiraSync, type JiraCfg } from './jira.js';
import { piDraft } from './pi.js';
import {
  AI_TASKS,
  cleanScreens,
  isQ,
  type AiTask,
  type Card,
  type Feedback,
  type ProposalItem,
  type Skill,
} from '@vantage/shared';

export const VERSION = '0.1.0';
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
}

export async function build(cfg: Cfg) {
  const store = new Store(cfg.dataDir);
  if (store.isEmpty() && cfg.seed === 'sample') seed(store);
  ensureSkills(store);
  const ai: AiCfg = cfg.ai || { provider: 'off', key: '', model: '', baseUrl: '' };
  const jc: JiraCfg = cfg.jira || { base: '', email: '', token: '', project: '', issueType: 'Epic' };
  const app = Fastify({ logger: false, bodyLimit: 20 * 1024 * 1024 });
  await app.register(cookie);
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
  /* accounts mode: nothing but sign-in is reachable without a session */
  if (accounts)
    app.addHook('onRequest', async (r, rep) => {
      const u = r.url.split('?')[0];
      if (u.startsWith('/api/') && !['/api/me', '/api/login', '/api/logout'].includes(u) && !userOf(r))
        return rep.code(401).send({ error: 'Sign in first.' });
    });
  const isCol = (c: string): c is Collection => (COLLECTIONS as readonly string[]).includes(c);
  /** every write: a writer role and a name for the log */
  const writer = (r: FastifyRequest, admin = false) => {
    const ro = role(r);
    if (admin ? ro !== 'admin' : ro === 'reader') throw new WriteError(403, admin ? 'Admin only' : 'Read-only access');
    const n = who(r);
    if (!n) throw new WriteError(400, 'Give your name before the first change; it goes into the log.');
    return ro === 'admin' ? `${n} (admin)` : n;
  };
  app.setErrorHandler((e: Error, _r, rep: FastifyReply) => {
    if (e instanceof WriteError)
      return rep.code(e.status).send({ error: e.message, conflicts: e.conflicts, current: e.current });
    const st = (e as { statusCode?: number }).statusCode;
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
  /* AI: admin only; the server builds the context from the stored data; results are proposals the person reviews */
  const turns = new Map<string, number>();
  const scripted = (key: string) => {
    const v = ai.script?.[key];
    if (v === undefined) return undefined;
    if (!Array.isArray(v)) return v as Record<string, unknown>;
    const i = turns.get(key) || 0;
    turns.set(key, i + 1);
    return v[i % v.length] as Record<string, unknown>;
  };
  const run = async (user: string, mockOf: () => Record<string, unknown>, key = '') =>
    ai.provider === 'mock'
      ? structuredClone(scripted(key) ?? mockOf())
      : parseJson(
          await callModel(
            ai,
            'You are the planning assistant of a product team. Follow the rules in the message exactly.',
            user,
          ),
        );
  app.post('/api/ai/:task', async r => {
    const t = (r.params as { task: string }).task as AiTask;
    if (!AI_TASKS.includes(t)) throw new WriteError(404, 'unknown AI task');
    const by = writer(r, true);
    const p = (r.body || {}) as Record<string, string>;
    const { user, mockOf } = buildTask(store, t, p);
    const out = await run(user, mockOf, t);
    store.logSystem(by, `AI: ${t}`, p.cardId || p.decisionId || p.pi || '');
    if (t === 'exposure') {
      if (!['high', 'mid', 'low'].includes(String(out.level)))
        throw new WriteError(502, 'The AI gave no usable exposure level.');
      const x = store.get('extdeps', p.extId)!;
      store.update(
        'extdeps',
        p.extId,
        {
          baseRev: x.rev,
          base: { aiExposure: x.aiExposure },
          set: { aiExposure: { level: out.level, why: String(out.why || '') } },
          reason: 'AI exposure proposal (not applied)',
        },
        by,
      );
    }
    if (t === 'mockup') out.screens = cleanScreens(out.screens);
    if (t === 'legal' && out.suggested === 'green') {
      out.suggested = null;
      out.note = 'The AI suggested green; the system does not accept that — only a person sets green.';
    }
    if (t === 'decision_update') {
      const d = store.get('decisions', p.decisionId)!;
      const allowed = new Set(['q', 'spec.goal', 'spec.scope', 'spec.ac', 'spec.out']);
      const items: ProposalItem[] = (
        (out.changes as { cardId: string; field: string; value: unknown; why: string }[]) || []
      )
        .filter(x => store.get('cards', x.cardId) && allowed.has(x.field) && (x.field !== 'q' || isQ(x.value)))
        .map(x => {
          const c = store.get('cards', x.cardId) as unknown as Card;
          return x.field === 'q'
            ? { op: 'move', cardId: x.cardId, from: c.q, to: String(x.value), reason: x.why, sel: true }
            : {
                op: 'field',
                cardId: x.cardId,
                field: x.field,
                from: x.field.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], c),
                to: x.value,
                reason: x.why,
                sel: true,
              };
        });
      if (!items.length)
        return { summary: out.summary, proposal: null, note: 'The decision does not need a roadmap update.' };
      const prop = store.create(
        'proposals',
        {
          title: `After the decision “${d.title}”`,
          summary: String(out.summary || ''),
          source: `decision:${d.id}`,
          status: 'pending',
          items,
        },
        by,
        'AI proposal after a decision',
      );
      return { summary: out.summary, proposal: prop };
    }
    return out;
  });
  app.post('/api/ai-improve/:task', async r => {
    const t = (r.params as { task: string }).task as AiTask;
    if (!AI_TASKS.includes(t)) throw new WriteError(404, 'unknown AI task');
    writer(r, true);
    const { user, mockOf } = improvePrompt(store, t);
    return run(user, mockOf, `improve:${t}`);
  });
  app.post('/api/skills/:task/feedback', async r => {
    const t = (r.params as { task: string }).task;
    const by = writer(r);
    const k = store.get('skills', t) as unknown as Skill | undefined;
    if (!k) throw new WriteError(404, 'unknown skill');
    const b = r.body as { reasons?: string[]; note?: string; excerpt?: string };
    const f: Feedback = {
      at: new Date().toISOString(),
      by,
      reasons: (b.reasons || []).slice(0, 8).map(String),
      note: String(b.note || '').slice(0, 1000),
      excerpt: String(b.excerpt || '').slice(0, 400),
      applied: false,
    };
    return store.update(
      'skills',
      t,
      {
        baseRev: k.rev,
        base: {},
        set: { feedback: [...(k.feedback || []), f].slice(-80) },
        force: ['feedback'],
        reason: `Feedback: ${f.reasons.join(', ')}`,
      },
      by,
    );
  });
  app.get('/api/pi/:q/draft', async r => {
    const q = (r.params as { q: string }).q;
    if (!isQ(q)) throw new WriteError(400, 'quarter like 27Q1');
    return { pi: q, objectives: piDraft(store, q), engine: 'rules' };
  });
  /* exports */
  app.get('/api/export/integrity.csv', async (_r, rep) => {
    rep
      .header('content-type', 'text/csv; charset=utf-8')
      .header('content-disposition', 'attachment; filename="integrity.csv"');
    return integrityCsv(integrity(store));
  });
  app.get('/api/export/check', async () => integrity(store));
  app.get('/api/export/concepts', async (r, rep) => {
    const ids = String((r.query as { ids?: string }).ids || '')
      .split(',')
      .filter(Boolean);
    store.logSystem(who(r) || 'viewer', 'Concept export', ids.join(', ') || 'all');
    rep
      .header('content-type', 'text/html; charset=utf-8')
      .header('content-disposition', `attachment; filename="concepts-${new Date().toISOString().slice(0, 10)}.html"`);
    return conceptHtml(store, ids);
  });
  app.get('/api/export/executive', async (r, rep) => {
    const chk = integrity(store);
    if (chk.some(c => c.level === 'FAIL') && (r.query as { force?: string }).force !== '1')
      return rep.code(409).send({ error: 'Data integrity check failed', checks: chk });
    store.logSystem(who(r) || 'viewer', 'Executive export', chk.map(c => c.level).join(','));
    rep
      .header('content-type', 'text/html; charset=utf-8')
      .header(
        'content-disposition',
        `attachment; filename="executive-overview-${new Date().toISOString().slice(0, 10)}.html"`,
      );
    return executiveHtml(store);
  });
  /* Jira */
  app.post('/api/jira/export', async r => {
    const by = writer(r, true);
    const q = String((r.body as { q?: string })?.q || '');
    if (!isQ(q)) throw new WriteError(400, 'quarter like 27Q1');
    return jiraExport(jc, store, q, by);
  });
  app.post('/api/jira/import', async r => jiraSync(jc, store, writer(r, true)));
  app.post('/api/jira/sync', async r => jiraSync(jc, store, writer(r, true)));
  app.post('/api/jira/resolve', async r => {
    const by = writer(r, true);
    const b = (r.body || {}) as { cardId?: string; keep?: string };
    if (b.keep !== 'vantage' && b.keep !== 'jira') throw new WriteError(400, 'keep must be vantage or jira');
    return jiraResolve(jc, store, String(b.cardId || ''), b.keep, by);
  });
  const stopJira = startJiraSync(jc, store, cfg.jiraSyncMinutes || 0);
  app.addHook('onClose', async () => stopJira());
  app.post('/api/login', async (r, rep) => {
    const pw = String((r.body as { password?: string })?.password || '');
    if (users) {
      const b = r.body as { email?: string };
      let u;
      try {
        u = users.login(String(b?.email || ''), pw);
      } catch (e) {
        await new Promise(res => setTimeout(res, 400));
        throw e;
      }
      rep.setCookie('vantage_session', users.token(u, cfg.secret), {
        path: '/',
        httpOnly: true,
        sameSite: 'strict',
        secure: cfg.secureCookie,
        maxAge: 7 * 24 * 3600,
      });
      store.logSystem(u.name, 'Signed in', u.email);
      return { role: u.role, mustChange: u.mustChange };
    }
    if (!cfg.adminHash || !checkPassword(pw, cfg.adminHash)) {
      await new Promise(res => setTimeout(res, 400));
      return rep.code(401).send({ error: 'Wrong password' });
    }
    rep.setCookie('vantage_admin', adminToken(cfg), {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: cfg.secureCookie,
      maxAge: 12 * 3600,
    });
    return { role: 'admin' };
  });
  app.post('/api/logout', async (_r, rep) => {
    rep.clearCookie('vantage_admin', { path: '/' });
    rep.clearCookie('vantage_session', { path: '/' });
    return { ok: true };
  });
  /* accounts: own password, and account management for admins */
  app.post('/api/me/password', async (r, rep) => {
    const u = userOf(r);
    if (!users || !u) throw new WriteError(400, 'Accounts are not enabled.');
    const b = (r.body || {}) as { current?: string; next?: string };
    const n = users.changePassword(u.id, String(b.current || ''), String(b.next || ''));
    rep.setCookie('vantage_session', users.token(n, cfg.secret), {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: cfg.secureCookie,
      maxAge: 7 * 24 * 3600,
    });
    store.logSystem(n.name, 'Password changed', '');
    return { ok: true };
  });
  const needUsers = (r: FastifyRequest) => {
    if (!users) throw new WriteError(404, 'Accounts are not enabled (AUTH_MODE=accounts).');
    return writer(r, true);
  };
  app.get('/api/users', async r => {
    needUsers(r);
    return users!.all();
  });
  app.post('/api/users', async r => {
    const by = needUsers(r);
    const b = (r.body || {}) as { email?: string; name?: string; role?: Role };
    const out = users!.create(String(b.email || ''), String(b.name || ''), (b.role || 'editor') as Role);
    store.logSystem(by, 'Account created', `${out.user.email} (${out.user.role})`);
    return out;
  });
  app.patch('/api/users/:id', async r => {
    const by = needUsers(r);
    const b = (r.body || {}) as { name?: string; role?: Role; disabled?: boolean; reset?: boolean };
    const out = users!.update((r.params as { id: string }).id, b);
    store.logSystem(by, 'Account changed', `${out.user.email}: ${Object.keys(b).join(', ')}`);
    return out;
  });

  app.get('/api/data', async () => store.all());
  app.get('/api/changes', async (r, rep) => {
    const since = Number((r.query as { since?: string }).since || 0);
    const ch = store.changes(since);
    if (!ch) return rep.code(410).send({ error: 'reload' });
    return { seq: store.seq, changes: ch };
  });
  app.post('/api/:col', async r => {
    const { col } = r.params as { col: string };
    if (!isCol(col)) throw new WriteError(404, 'unknown collection');
    const by = writer(r);
    const b = r.body as { data: Record<string, unknown>; reason?: string; id?: string };
    return store.create(col, b.data || {}, by, b.reason, b.id);
  });
  app.patch('/api/:col/:id', async r => {
    const { col, id } = r.params as { col: string; id: string };
    if (!isCol(col)) throw new WriteError(404, 'unknown collection');
    const by = writer(r);
    return store.update(col, id, r.body as Patch, by);
  });
  app.post('/api/batch', async r => {
    const by = writer(r);
    const b = r.body as { ops: { col: string; id: string; patch: Patch; action?: 'move' | 'update' }[] };
    if (!Array.isArray(b.ops) || !b.ops.length) throw new WriteError(400, 'no operations');
    b.ops.forEach(o => {
      if (!isCol(o.col)) throw new WriteError(404, 'unknown collection');
    });
    return store.batch(b.ops as { col: Collection; id: string; patch: Patch; action?: 'move' | 'update' }[], by);
  });
  app.delete('/api/:col/:id', async r => {
    const { col, id } = r.params as { col: string; id: string };
    if (!isCol(col)) throw new WriteError(404, 'unknown collection');
    store.remove(col, id, writer(r), (r.query as { reason?: string }).reason);
    return { ok: true };
  });
  app.get('/api/log', async r => {
    const q = r.query as { col?: string; recId?: string; limit?: string };
    return store.logs({ col: q.col, recId: q.recId, limit: Number(q.limit) || 500 });
  });
  app.get('/api/trash', async () => store.trash());
  app.post('/api/trash/:id/restore', async r => store.restore((r.params as { id: string }).id, writer(r)));
  app.delete('/api/trash/:id', async r => {
    writer(r, true);
    store.purge((r.params as { id: string }).id);
    return { ok: true };
  });

  /* concept and strategy versions: list and restore (the restore is itself a new version) */
  app.get('/api/versions/:col/:id', async r => {
    const { col, id } = r.params as { col: string; id: string };
    if (!isCol(col)) throw new WriteError(404, 'unknown collection');
    return store.versions(col, id);
  });
  app.post('/api/versions/:col/:id/:rev/restore', async r => {
    const { col, id, rev } = r.params as { col: string; id: string; rev: string };
    if (!isCol(col)) throw new WriteError(404, 'unknown collection');
    const by = writer(r);
    const v = store.versions(col, id).find(x => x.rev === Number(rev));
    const cur = store.get(col, id);
    if (!v || !cur) throw new WriteError(404, 'version not found');
    const set: Record<string, unknown> = {};
    Object.keys({ ...v, ...cur }).forEach(k => {
      if (!['id', 'rev', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy'].includes(k)) set[k] = v[k] ?? null;
    });
    return store.update(
      col,
      id,
      { baseRev: cur.rev, base: {}, set, reason: `Restored version ${rev}`, force: Object.keys(set) },
      by,
    );
  });
  /* proposals: larger changes wait for an admin; an applied proposal can be undone */
  app.post('/api/proposals/:id/:act', async r => {
    const { id, act } = r.params as { id: string; act: string };
    const by = writer(r, true);
    const p = store.get('proposals', id) as (Proposal & Record<string, unknown>) | undefined;
    if (!p) throw new WriteError(404, 'not found');
    const pset = (set: Record<string, unknown>) =>
      store.update(
        'proposals',
        id,
        {
          baseRev: p.rev,
          base: {},
          set: { ...set, decidedBy: by, decidedAt: new Date().toISOString() },
          force: Object.keys(set).concat(['decidedBy', 'decidedAt']),
        },
        by,
      );
    if (act === 'reject') {
      if (p.status !== 'pending') throw new WriteError(409, 'not pending');
      return pset({ status: 'rejected' });
    }
    if (act === 'apply') {
      if (p.status !== 'pending') throw new WriteError(409, 'not pending');
      const sel = (r.body as { sel?: number[] })?.sel;
      const items = p.items.filter((i, k) => (sel ? sel.includes(k) : i.sel));
      const undo: { cardId: string; set: Record<string, unknown> }[] = [];
      store.batch(
        items.map(i => {
          const c = store.get('cards', i.cardId);
          if (!c) throw new WriteError(404, `item ${i.cardId} no longer exists`);
          if (i.op === 'move') {
            undo.push({ cardId: i.cardId, set: { q: c.q } });
            return {
              col: 'cards' as const,
              id: i.cardId,
              action: 'move' as const,
              patch: { baseRev: c.rev, base: {}, set: { q: i.to }, reason: `${p.title}: ${i.reason}`, force: ['q'] },
            };
          }
          const [top, sub] = i.field.split('.');
          const cur = c[top] as Record<string, unknown>;
          const value = sub ? { ...cur, [sub]: i.to } : i.to;
          undo.push({ cardId: i.cardId, set: { [top]: c[top] } });
          const ai = [...new Set([...((c.ai as string[]) || []), i.field])],
            aiPrev = { ...((c.aiPrev as Record<string, unknown>) || {}), [i.field]: i.from };
          return {
            col: 'cards' as const,
            id: i.cardId,
            action: 'update' as const,
            patch: {
              baseRev: c.rev,
              base: {},
              set: { [top]: value, ai, aiPrev },
              reason: `${p.title}: ${i.reason}`,
              force: [top, 'ai', 'aiPrev'],
            },
          };
        }),
        by,
      );
      return pset({ status: 'applied', undo });
    }
    if (act === 'undo') {
      if (p.status !== 'applied' || !p.undo) throw new WriteError(409, 'not applied');
      store.batch(
        p.undo
          .filter(u => store.get('cards', u.cardId))
          .map(u => {
            const c = store.get('cards', u.cardId)!;
            return {
              col: 'cards' as const,
              id: u.cardId,
              action: 'update' as const,
              patch: { baseRev: c.rev, base: {}, set: u.set, reason: `Undo: ${p.title}`, force: Object.keys(u.set) },
            };
          }),
        by,
      );
      return pset({ status: 'undone' });
    }
    throw new WriteError(400, 'unknown action');
  });

  app.get('/api/admin/snapshots', async r => {
    writer(r, true);
    return store.snapshots();
  });
  app.post('/api/admin/snapshots', async r => {
    writer(r, true);
    return { name: await store.snapshot('manual') };
  });
  /* data portability: full export, checked import (a snapshot is taken first, so the import can be undone) */
  app.get('/api/admin/export.json', async (r, rep) => {
    if (role(r) !== 'admin') throw new WriteError(403, 'Admin only');
    store.logSystem(`${who(r) || 'admin'} (admin)`, 'Workspace exported', 'JSON');
    rep.header('content-disposition', `attachment; filename="vantage-${new Date().toISOString().slice(0, 10)}.json"`);
    return { format: FORMAT, exportedAt: new Date().toISOString(), version: VERSION, ...store.dump() };
  });
  app.post('/api/admin/import/check', async r => {
    writer(r, true);
    const { data: _d, ...rep } = checkImport(r.body);
    return rep;
  });
  app.post('/api/admin/import', async r => {
    const by = writer(r, true);
    const c = checkImport(r.body);
    if (!c.ok || !c.data) throw new WriteError(400, c.errors.join(' ') || 'The file did not pass the check.');
    const snapshot = await store.importData(c.data as never, by);
    return { ok: true, counts: c.counts, warnings: c.warnings, snapshot };
  });
  app.post('/api/admin/snapshots/:name/restore', async r => {
    const by = writer(r, true);
    await store.restoreSnapshot((r.params as { name: string }).name, by);
    return { ok: true };
  });
  app.get('/api/admin/export', async (r, rep) => {
    writer(r, true);
    rep.header('content-disposition', `attachment; filename="vantage-${new Date().toISOString().slice(0, 10)}.json"`);
    return store.all();
  });

  if (cfg.webDir && existsSync(cfg.webDir)) {
    await app.register(fstatic, { root: path.resolve(cfg.webDir), wildcard: false });
    app.setNotFoundHandler((r, rep) =>
      r.url.startsWith('/api/') ? rep.code(404).send({ error: 'not found' }) : rep.sendFile('index.html'),
    );
  }
  const daily = setInterval(() => {
    store.dailySnapshot().catch(() => {});
  }, 3600e3);
  daily.unref();
  store.dailySnapshot().catch(() => {});
  app.addHook('onClose', async () => {
    clearInterval(daily);
    await store.settle();
  });
  return { app, store };
}
