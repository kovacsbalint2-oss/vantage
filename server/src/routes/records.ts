import { type Collection, type Patch } from '@vantage/shared';
import { WriteError } from '../store.js';
import type { Ctx } from './context.js';
import { checkPiGoal } from '../pigoals.js';

/** Records: data, change feed, create/update/batch/delete, log, trash, versions. */
export function registerRecords(ctx: Ctx) {
  const { app, store, writer, isCol } = ctx;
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
    if (col === 'pigoals') checkPiGoal(store, undefined, b.data || {});
    return store.create(col, b.data || {}, by, b.reason, b.id);
  });
  app.patch('/api/:col/:id', async r => {
    const { col, id } = r.params as { col: string; id: string };
    if (!isCol(col)) throw new WriteError(404, 'unknown collection');
    const by = writer(r);
    if (col === 'pigoals') checkPiGoal(store, id, (r.body as Patch).set || {});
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
}
