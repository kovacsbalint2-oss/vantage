import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
let dir = '', ctx: Awaited<ReturnType<typeof build>>;
const H = { 'x-vantage-name': encodeURIComponent('Tester') };
beforeEach(async () => { dir = mkdtempSync(path.join(tmpdir(), 'vantage-')); ctx = await build({ dataDir: dir, writeAccess: 'all', adminHash: hashPassword('pw'), secret: 's', seed: 'sample', secureCookie: false }); });
afterEach(async () => { await ctx.app.close(); rmSync(dir, { recursive: true, force: true }); });
const inj = (o: Parameters<typeof ctx.app.inject>[0]) => ctx.app.inject(o);
describe('api', () => {
  it('seeds a sample workspace', async () => { const r = await inj({ url: '/api/data' }); expect(Object.keys(r.json().cols.cards).length).toBeGreaterThan(10); });
  it('requires a name for writes and logs the change with the reason', async () => {
    expect((await inj({ method: 'PATCH', url: '/api/cards/c01', payload: { baseRev: 1, base: { title: 'Live charger availability map' }, set: { title: 'X' } } })).statusCode).toBe(400);
    const r = await inj({ method: 'PATCH', url: '/api/cards/c01', headers: H, payload: { baseRev: 1, base: { title: 'Live charger availability map' }, set: { title: 'X' }, reason: 'rename' } });
    expect(r.json()).toMatchObject({ title: 'X', rev: 2 });
    expect((await inj({ url: '/api/log?recId=c01' })).json()[0]).toMatchObject({ by: 'Tester', reason: 'rename', changes: [{ field: 'title', to: 'X' }] });
  });
  it('merges concurrent edits of different fields and reports same-field conflicts', async () => {
    await inj({ method: 'PATCH', url: '/api/cards/c02', headers: H, payload: { baseRev: 1, base: { title: 'Plug & Charge contract certificates' }, set: { title: 'A' } } });
    const ok = await inj({ method: 'PATCH', url: '/api/cards/c02', headers: H, payload: { baseRev: 1, base: { status: 'dev' }, set: { status: 'done' } } });
    expect(ok.statusCode).toBe(200);
    const bad = await inj({ method: 'PATCH', url: '/api/cards/c02', headers: H, payload: { baseRev: 1, base: { title: 'Plug & Charge contract certificates' }, set: { title: 'B' } } });
    expect(bad.statusCode).toBe(409); expect(bad.json().conflicts[0].field).toBe('title');
  });
  it('rolls back a failing batch', async () => {
    const before = ctx.store.get('cards', 'c03')!.q;
    const r = await inj({ method: 'POST', url: '/api/batch', headers: H, payload: { ops: [{ col: 'cards', id: 'c03', patch: { baseRev: 1, base: {}, set: { q: '30Q1' } } }, { col: 'cards', id: 'nope', patch: { baseRev: 1, base: {}, set: { q: '30Q1' } } }] } });
    expect(r.statusCode).toBe(404); expect(ctx.store.get('cards', 'c03')!.q).toBe(before);
  });
  it('moves deletions to the trash and restores them', async () => {
    await inj({ method: 'DELETE', url: '/api/cards/c14', headers: H }); expect(ctx.store.get('cards', 'c14')).toBeUndefined();
    const t = (await inj({ url: '/api/trash' })).json()[0]; expect(t.rec.id).toBe('c14');
    await inj({ method: 'POST', url: `/api/trash/${t.id}/restore`, headers: H }); expect(ctx.store.get('cards', 'c14')).toBeDefined();
  });
  it('keeps admin functions behind the admin login', async () => {
    expect((await inj({ url: '/api/admin/snapshots', headers: H })).statusCode).toBe(403);
    expect((await inj({ method: 'POST', url: '/api/login', payload: { password: 'no' } })).statusCode).toBe(401);
    const l = await inj({ method: 'POST', url: '/api/login', payload: { password: 'pw' } }); const ck = l.cookies[0];
    const s = await inj({ url: '/api/admin/snapshots', headers: { ...H, cookie: `${ck.name}=${ck.value}` } }); expect(s.statusCode).toBe(200);
  });
  it('serves a change feed for live refresh', async () => {
    const seq = (await inj({ url: '/api/data' })).json().seq;
    await inj({ method: 'PATCH', url: '/api/cards/c01', headers: H, payload: { baseRev: 1, base: { status: 'done' }, set: { status: 'dev' } } });
    const ch = (await inj({ url: `/api/changes?since=${seq}` })).json(); expect(ch.changes).toHaveLength(1); expect(ch.changes[0].rec.status).toBe('dev');
  });
});
