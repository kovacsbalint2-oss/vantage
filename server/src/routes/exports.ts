import { conceptHtml, executiveHtml, integrity, integrityCsv } from '../export.js';
import type { Ctx } from './context.js';

/** Integrity check, concept and executive HTML exports. */
export function registerExports(ctx: Ctx) {
  const { app, store, who } = ctx;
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
}
