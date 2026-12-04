import { WriteError } from '../store.js';
import { jiraExport, jiraResolve, jiraSync, startJiraSync } from '../jira.js';
import { isQ } from '@vantage/shared';
import type { Ctx } from './context.js';

/** Jira export, two-way sync and conflict resolution; optional background sync. */
export function registerJira(ctx: Ctx) {
  const { app, store, cfg, jc, writer } = ctx;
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
}
