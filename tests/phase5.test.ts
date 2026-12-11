import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
import { checkImport } from '../server/src/portability.js';
import { mockupHtml } from '@vantage/shared';
let dir = '',
  ctx: Awaited<ReturnType<typeof build>>;
const H = { 'x-vantage-name': 'Tester' };
const inj = (o: Parameters<typeof ctx.app.inject>[0]) => ctx.app.inject(o);
const admin = async () => {
  const l = await inj({ method: 'POST', url: '/api/login', payload: { password: 'pw' } });
  const ck = l.cookies[0];
  return { ...H, cookie: `${ck.name}=${ck.value}` };
};
beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'vantage-'));
  ctx = await build({
    dataDir: dir,
    writeAccess: 'all',
    adminHash: hashPassword('pw'),
    secret: 's',
    seed: 'sample',
    secureCookie: false,
  });
});
afterEach(async () => {
  await ctx.app.close();
  rmSync(dir, { recursive: true, force: true });
});
describe('workspace export and import', () => {
  it('exports for admins only, and the export passes its own check', async () => {
    expect((await inj({ method: 'GET', url: '/api/admin/export.json' })).statusCode).toBe(403);
    const h = await admin();
    const { 'x-vantage-name': _n, ...cookieOnly } = h;
    const ex = (await inj({ method: 'GET', url: '/api/admin/export.json', headers: cookieOnly })).json();
    expect(ex.format).toBe('vantage-workspace');
    const n = ctx.store.list('cards').length;
    expect(Object.keys(ex.cols.cards).length).toBe(n);
    const rep = checkImport(ex);
    expect(rep.errors).toEqual([]);
    expect(rep.ok).toBe(true);
    expect(rep.counts.cards).toBe(n);
    expect(rep.errors).toEqual([]);
  });
  it('rejects broken files and warns about broken links', () => {
    expect(checkImport([]).ok).toBe(false);
    expect(checkImport({ format: 'x', v: 1, cols: {} }).errors[0]).toMatch(/Not a Vantage export/);
    expect(checkImport({ format: 'vantage-workspace', v: 1, cols: { nope: {} } }).errors[0]).toMatch(
      /Unknown collection/,
    );
    expect(
      checkImport({ format: 'vantage-workspace', v: 1, cols: { cards: { a: { id: 'b', rev: 1 } } } }).errors[0],
    ).toMatch(/id inside/);
    const r = checkImport({
      format: 'vantage-workspace',
      v: 1,
      cols: {
        cards: {
          a: {
            ...{ id: 'a', rev: 1, createdAt: '', createdBy: '', updatedAt: '', updatedBy: '' },
            ...{
              kind: 'capability',
              title: 'A',
              q: '27Q1',
              lanes: [],
              status: 'backlog',
              concepts: ['gone'],
              prereqs: [],
            },
          },
        },
      },
    });
    expect(r.ok).toBe(true);
    expect(r.warnings.join(' ')).toMatch(/missing concept/);
  });
  it('import replaces the workspace after a snapshot, and the snapshot restores it', async () => {
    const h = await admin();
    const { 'x-vantage-name': _n, ...ck } = h;
    const ex = (await inj({ method: 'GET', url: '/api/admin/export.json', headers: ck })).json();
    delete ex.cols.cards.c01;
    const r = await inj({ method: 'POST', url: '/api/admin/import', headers: h, payload: ex });
    expect(r.statusCode).toBe(200);
    expect(ctx.store.get('cards', 'c01')).toBeUndefined();
    expect(ctx.store.get('cards', 'c02')).toBeTruthy();
    expect((await inj({ method: 'POST', url: '/api/admin/import', headers: H, payload: ex })).statusCode).toBe(403);
    expect(
      (await inj({ method: 'POST', url: '/api/admin/import', headers: h, payload: { format: 'x' } })).statusCode,
    ).toBe(400);
    const snaps = (await inj({ method: 'GET', url: '/api/admin/snapshots', headers: h })).json() as string[];
    const before = snaps.find(s => s.includes('before-restore'))!;
    await inj({ method: 'POST', url: `/api/admin/snapshots/${before}/restore`, headers: h });
    expect(ctx.store.get('cards', 'c01')).toBeTruthy();
  });
});
describe('concept export', () => {
  it('renders the chosen concepts without script', async () => {
    const r = await inj({ method: 'GET', url: '/api/export/concepts?ids=plugcharge' });
    expect(r.statusCode).toBe(200);
    expect(r.body).toContain('Plug &amp; Charge');
    expect(r.body).not.toContain('<script');
    expect(r.body).not.toContain('Fleet portal for business');
    const all = (await inj({ method: 'GET', url: '/api/export/concepts' })).body;
    expect((all.match(/<article class="con"/g) || []).length).toBe(3);
  });
  it('mockup HTML escapes text and ignores unsafe tokens', () => {
    const h = mockupHtml(
      {
        platform: 'mobile',
        color: true,
        screens: [{ title: '<b>x</b>', blocks: [{ t: 'button', text: '<script>' }] }],
      },
      { colors: { primary: 'red;}body{display:none' }, radius: '8', font: 'Inter', nav: ['Home'], menu: [] },
    );
    expect(h).not.toContain('<script>');
    expect(h).toContain('&lt;script&gt;');
    expect(h).toContain('--mk-pri:#111');
    expect(h).toContain('--mk-rad:8px');
  });
});
