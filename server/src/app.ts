import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import cookie from '@fastify/cookie';
import fstatic from '@fastify/static';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { COLLECTIONS, type Collection, type Me, type Patch, type Proposal, type Role } from '@vantage/shared';
import { Store, WriteError } from './store.js';
import { adminToken, checkPassword, roleOf, type AuthCfg } from './auth.js';
import { seed } from './seed.js';

export const VERSION = '0.1.0';
export interface Cfg extends AuthCfg { dataDir: string; webDir?: string; seed: 'sample' | 'none'; secureCookie: boolean }

export async function build(cfg: Cfg) {
  const store = new Store(cfg.dataDir);
  if (store.isEmpty() && cfg.seed === 'sample') seed(store);
  const app = Fastify({ logger: false, bodyLimit: 20 * 1024 * 1024 });
  await app.register(cookie);
  const role = (r: FastifyRequest): Role => roleOf(r.cookies.vantage_admin, cfg);
  const who = (r: FastifyRequest) => { const h = r.headers['x-vantage-name']; try { return decodeURIComponent(String(h || '')).trim().slice(0, 80); } catch { return ''; } };
  const isCol = (c: string): c is Collection => (COLLECTIONS as readonly string[]).includes(c);
  /** every write: a writer role and a name for the log */
  const writer = (r: FastifyRequest, admin = false) => {
    const ro = role(r); if (admin ? ro !== 'admin' : ro === 'reader') throw new WriteError(403, admin ? 'Admin only' : 'Read-only access');
    const n = who(r); if (!n) throw new WriteError(400, 'Give your name before the first change; it goes into the log.'); return ro === 'admin' ? `${n} (admin)` : n;
  };
  app.setErrorHandler((e: Error, _r, rep: FastifyReply) => {
    if (e instanceof WriteError) return rep.code(e.status).send({ error: e.message, conflicts: e.conflicts, current: e.current });
    const st = (e as { statusCode?: number }).statusCode; return rep.code(st && st < 500 ? st : 500).send({ error: st && st < 500 ? e.message : 'Server error' });
  });

  app.get('/api/me', async r => ({ role: role(r), name: who(r), writeAccess: cfg.writeAccess, version: VERSION } satisfies Me));
  app.post('/api/login', async (r, rep) => {
    const pw = String((r.body as { password?: string })?.password || '');
    if (!cfg.adminHash || !checkPassword(pw, cfg.adminHash)) { await new Promise(res => setTimeout(res, 400)); return rep.code(401).send({ error: 'Wrong password' }); }
    rep.setCookie('vantage_admin', adminToken(cfg), { path: '/', httpOnly: true, sameSite: 'strict', secure: cfg.secureCookie, maxAge: 12 * 3600 }); return { role: 'admin' };
  });
  app.post('/api/logout', async (_r, rep) => { rep.clearCookie('vantage_admin', { path: '/' }); return { ok: true }; });

  app.get('/api/data', async () => store.all());
  app.get('/api/changes', async (r, rep) => { const since = Number((r.query as { since?: string }).since || 0); const ch = store.changes(since); if (!ch) return rep.code(410).send({ error: 'reload' }); return { seq: store.seq, changes: ch }; });
  app.post('/api/:col', async r => { const { col } = r.params as { col: string }; if (!isCol(col)) throw new WriteError(404, 'unknown collection'); const by = writer(r); const b = r.body as { data: Record<string, unknown>; reason?: string; id?: string }; return store.create(col, b.data || {}, by, b.reason, b.id); });
  app.patch('/api/:col/:id', async r => { const { col, id } = r.params as { col: string; id: string }; if (!isCol(col)) throw new WriteError(404, 'unknown collection'); const by = writer(r); return store.update(col, id, r.body as Patch, by); });
  app.post('/api/batch', async r => { const by = writer(r); const b = r.body as { ops: { col: string; id: string; patch: Patch; action?: 'move' | 'update' }[] };
    if (!Array.isArray(b.ops) || !b.ops.length) throw new WriteError(400, 'no operations'); b.ops.forEach(o => { if (!isCol(o.col)) throw new WriteError(404, 'unknown collection'); });
    return store.batch(b.ops as { col: Collection; id: string; patch: Patch; action?: 'move' | 'update' }[], by); });
  app.delete('/api/:col/:id', async r => { const { col, id } = r.params as { col: string; id: string }; if (!isCol(col)) throw new WriteError(404, 'unknown collection'); store.remove(col, id, writer(r), (r.query as { reason?: string }).reason); return { ok: true }; });
  app.get('/api/log', async r => { const q = r.query as { col?: string; recId?: string; limit?: string }; return store.logs({ col: q.col, recId: q.recId, limit: Number(q.limit) || 500 }); });
  app.get('/api/trash', async () => store.trash());
  app.post('/api/trash/:id/restore', async r => store.restore((r.params as { id: string }).id, writer(r)));
  app.delete('/api/trash/:id', async r => { writer(r, true); store.purge((r.params as { id: string }).id); return { ok: true }; });

  /* concept and strategy versions: list and restore (the restore is itself a new version) */
  app.get('/api/versions/:col/:id', async r => { const { col, id } = r.params as { col: string; id: string }; if (!isCol(col)) throw new WriteError(404, 'unknown collection'); return store.versions(col, id); });
  app.post('/api/versions/:col/:id/:rev/restore', async r => { const { col, id, rev } = r.params as { col: string; id: string; rev: string }; if (!isCol(col)) throw new WriteError(404, 'unknown collection'); const by = writer(r);
    const v = store.versions(col, id).find(x => x.rev === Number(rev)); const cur = store.get(col, id); if (!v || !cur) throw new WriteError(404, 'version not found');
    const set: Record<string, unknown> = {}; Object.keys({ ...v, ...cur }).forEach(k => { if (!['id', 'rev', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy'].includes(k)) set[k] = v[k] ?? null; });
    return store.update(col, id, { baseRev: cur.rev, base: {}, set, reason: `Restored version ${rev}`, force: Object.keys(set) }, by); });
  /* proposals: larger changes wait for an admin; an applied proposal can be undone */
  app.post('/api/proposals/:id/:act', async r => { const { id, act } = r.params as { id: string; act: string }; const by = writer(r, true); const p = store.get('proposals', id) as (Proposal & Record<string, unknown>) | undefined; if (!p) throw new WriteError(404, 'not found');
    const pset = (set: Record<string, unknown>) => store.update('proposals', id, { baseRev: p.rev, base: {}, set: { ...set, decidedBy: by, decidedAt: new Date().toISOString() }, force: Object.keys(set).concat(['decidedBy', 'decidedAt']) }, by);
    if (act === 'reject') { if (p.status !== 'pending') throw new WriteError(409, 'not pending'); return pset({ status: 'rejected' }); }
    if (act === 'apply') { if (p.status !== 'pending') throw new WriteError(409, 'not pending'); const sel = (r.body as { sel?: string[] })?.sel; const items = p.items.filter(i => sel ? sel.includes(i.cardId) : i.sel);
      const undo = items.map(i => ({ cardId: i.cardId, q: (store.get('cards', i.cardId)?.q as string) || i.from, rev: 0 }));
      const recs = store.batch(items.map(i => { const c = store.get('cards', i.cardId); if (!c) throw new WriteError(404, `item ${i.cardId} no longer exists`); return { col: 'cards' as const, id: i.cardId, action: 'move' as const, patch: { baseRev: c.rev, base: {}, set: { q: i.to }, reason: `${p.title}: ${i.reason}`, force: ['q'] } }; }), by);
      recs.forEach((x, k) => { undo[k].rev = x.rev; }); return pset({ status: 'applied', undo }); }
    if (act === 'undo') { if (p.status !== 'applied' || !p.undo) throw new WriteError(409, 'not applied');
      store.batch(p.undo.filter(u => store.get('cards', u.cardId)).map(u => { const c = store.get('cards', u.cardId)!; return { col: 'cards' as const, id: u.cardId, action: 'move' as const, patch: { baseRev: c.rev, base: {}, set: { q: u.q }, reason: `Undo: ${p.title}`, force: ['q'] } }; }), by);
      return pset({ status: 'undone' }); }
    throw new WriteError(400, 'unknown action'); });

  app.get('/api/admin/snapshots', async r => { writer(r, true); return store.snapshots(); });
  app.post('/api/admin/snapshots', async r => { writer(r, true); return { name: await store.snapshot('manual') }; });
  app.post('/api/admin/snapshots/:name/restore', async r => { const by = writer(r, true); await store.restoreSnapshot((r.params as { name: string }).name, by); return { ok: true }; });
  app.get('/api/admin/export', async (r, rep) => { writer(r, true); rep.header('content-disposition', `attachment; filename="vantage-${new Date().toISOString().slice(0, 10)}.json"`); return store.all(); });

  if (cfg.webDir && existsSync(cfg.webDir)) {
    await app.register(fstatic, { root: path.resolve(cfg.webDir), wildcard: false });
    app.setNotFoundHandler((r, rep) => r.url.startsWith('/api/') ? rep.code(404).send({ error: 'not found' }) : rep.sendFile('index.html'));
  }
  const daily = setInterval(() => { store.dailySnapshot().catch(() => {}); }, 3600e3); daily.unref(); store.dailySnapshot().catch(() => {});
  app.addHook('onClose', async () => { clearInterval(daily); await store.settle(); });
  return { app, store };
}
