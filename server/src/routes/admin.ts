import { VERSION } from '../version.js';
import { WriteError } from '../store.js';
import { FORMAT, checkImport } from '../portability.js';
import type { Ctx } from './context.js';

/** Admin: snapshots, full export and checked import. */
export function registerAdmin(ctx: Ctx) {
  const { app, store, role, who, writer } = ctx;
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
}
