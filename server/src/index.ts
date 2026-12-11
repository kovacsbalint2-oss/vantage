import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { build } from './app.js';
import { hashPassword } from './auth.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const env = process.env;
if (!env.ADMIN_PASSWORD && !env.ADMIN_PASSWORD_HASH) console.warn('No ADMIN_PASSWORD set: admin login is disabled.');
const { app } = await build({
  dataDir: env.DATA_DIR || path.resolve(here, '../../data'),
  webDir: env.WEB_DIR || path.resolve(here, '../../web/dist'),
  writeAccess: env.WRITE_ACCESS === 'admin' ? 'admin' : 'all',
  adminHash: env.ADMIN_PASSWORD_HASH || (env.ADMIN_PASSWORD ? hashPassword(env.ADMIN_PASSWORD) : ''),
  secret: env.SESSION_SECRET || randomBytes(32).toString('hex'),
  seed: env.SEED === 'none' ? 'none' : 'sample',
  secureCookie: env.SECURE_COOKIE === 'true',
  ai: {
    provider: (['anthropic', 'openai', 'mock'].includes(env.AI_PROVIDER || '') ? env.AI_PROVIDER : 'off') as
      'anthropic' | 'openai' | 'mock' | 'off',
    key: env.AI_API_KEY || '',
    model: env.AI_MODEL || 'claude-sonnet-5-5',
    baseUrl: env.AI_BASE_URL || '',
    script: env.AI_SCRIPT ? JSON.parse(readFileSync(env.AI_SCRIPT, 'utf8')) : undefined,
  },
  jira: {
    base: env.JIRA_BASE_URL || '',
    email: env.JIRA_EMAIL || '',
    token: env.JIRA_API_TOKEN || '',
    project: env.JIRA_PROJECT || '',
    issueType: env.JIRA_ISSUE_TYPE || 'Epic',
    linkType: env.JIRA_LINK_TYPE || 'Blocks',
  },
  authMode: env.AUTH_MODE === 'accounts' ? 'accounts' : 'open',
  adminEmail: env.ADMIN_EMAIL || '',
  jiraSyncMinutes: Number(env.JIRA_SYNC_MINUTES || 0),
  logLevel: env.LOG_LEVEL || 'info',
  storage: env.STORAGE === 'json' ? 'json' : 'sqlite',
  snapshotKeep: Number(env.SNAPSHOT_KEEP || 30),
  backupCopyDir: env.BACKUP_COPY_DIR || '',
  metricsToken: env.METRICS_TOKEN || '',
});
const port = Number(env.PORT || 8080);
await app.listen({ port, host: env.HOST || '0.0.0.0' });
app.log.info(`Vantage on http://localhost:${port}`);
