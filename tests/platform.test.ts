import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { checkRecord } from '@vantage/shared/schema';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
import { Store, WriteError } from '../server/src/store.js';
import { SqlitePersistence } from '../server/src/persist-sqlite.js';
import { migrate, SCHEMA_VERSION } from '../server/src/migrations.js';
import type { Data } from '../server/src/persistence.js';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'vantage-p-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const card = { kind: 'capability', title: 'A', q: '27Q1', lanes: [], status: 'backlog', concepts: [], prereqs: [] };
const sqlite = () => new Store(dir, { persistence: new SqlitePersistence(dir), validate: checkRecord });

describe('SQLite persistence', () => {
  it('keeps records, the log and the change feed across a restart', async () => {
    const s = sqlite();
    const a = s.create('cards', card, 'T');
    s.update('cards', a.id, { baseRev: 1, base: { title: 'A' }, set: { title: 'B' } }, 'T');
    const seq = s.seq;
    await s.close();
    const t = sqlite();
    expect(t.get('cards', a.id)?.title).toBe('B');
    expect(t.seq).toBe(seq);
    expect(t.changes(seq - 1)).toHaveLength(1);
    expect(t.logs({ recId: a.id }).map(l => l.action)).toEqual(['update', 'create']);
    await t.close();
  });
  it('imports a data.json from an older version once and keeps it', async () => {
    writeFileSync(
      path.join(dir, 'data.json'),
      JSON.stringify({ v: 1, seq: 7, cols: {}, log: [], trash: [], meta: {} }),
    );
    const s = sqlite();
    expect(s.seq).toBe(7);
    expect(existsSync(path.join(dir, 'data.json.imported'))).toBe(true);
    await s.close();
  });
});

describe('records are checked against their schema', () => {
  it('refuses a malformed record and keeps the valid one', async () => {
    const s = sqlite();
    expect(() => s.create('cards', { ...card, q: 'next year' }, 'T')).toThrow(/quarter/);
    const a = s.create('cards', card, 'T');
    expect(() => s.update('cards', a.id, { baseRev: 1, base: {}, set: { status: 'whatever' } }, 'T')).toThrow(
      WriteError,
    );
    expect(s.get('cards', a.id)?.status).toBe('backlog');
    await s.close();
  });
});

describe('batch', () => {
  it('creates, updates and deletes together, or not at all — versions included', async () => {
    const s = sqlite();
    const a = s.create('cards', card, 'T');
    const c = s.create('concepts', { title: 'C', status: 'Drafted' }, 'T');
    const before = s.versions('concepts', c.id).length;
    expect(() =>
      s.batch(
        [
          { col: 'concepts', id: c.id, patch: { baseRev: 1, base: {}, set: { title: 'C2' } } },
          { op: 'create', col: 'cards', data: card },
          { op: 'delete', col: 'cards', id: 'missing' },
        ],
        'T',
      ),
    ).toThrow();
    expect(s.versions('concepts', c.id)).toHaveLength(before);
    expect(s.get('concepts', c.id)?.title).toBe('C');
    expect(s.list('cards')).toHaveLength(1);
    s.batch(
      [
        { op: 'create', col: 'cards', id: 'n1', data: card },
        { op: 'delete', col: 'cards', id: a.id },
      ],
      'T',
    );
    expect(s.get('cards', 'n1')).toBeTruthy();
    expect(s.get('cards', a.id)).toBeUndefined();
    expect(s.trash()).toHaveLength(1);
    await s.close();
  });
});

describe('snapshots', () => {
  it('are compressed, read back, copied to a second place and pruned', async () => {
    const copy = path.join(dir, 'copy');
    const s = new Store(dir, { persistence: new SqlitePersistence(dir), keepDaily: 2, copyDir: copy });
    s.create('cards', card, 'T');
    for (let i = 0; i < 4; i++) await s.snapshot('daily');
    const snaps = await s.snapshots();
    expect(snaps.every(f => f.endsWith('.json.gz'))).toBe(true);
    expect(snaps).toHaveLength(2);
    expect(readdirSync(copy).length).toBe(4);
    await s.restoreSnapshot(snaps[0], 'T');
    expect(s.list('cards')).toHaveLength(1);
    await s.close();
  });
});

describe('migrations', () => {
  it('bring old data to the current schema version, step by step', () => {
    const d = { v: 1, seq: 0, cols: { pigoals: { g: { id: 'g', title: 'G' } } }, log: [], trash: [], meta: {} };
    const done = migrate(d as unknown as Data);
    expect(d.v).toBe(SCHEMA_VERSION);
    expect(done[0]).toMatch(/^2:/);
    expect((d.cols.pigoals.g as Record<string, unknown>).krs).toEqual([]);
    expect(migrate(d as unknown as Data)).toEqual([]);
  });
});

describe('HTTP layer', () => {
  let ctx: Awaited<ReturnType<typeof build>>;
  beforeEach(async () => {
    ctx = await build({
      dataDir: dir,
      writeAccess: 'all',
      adminHash: hashPassword('pw'),
      secret: 's',
      seed: 'sample',
      secureCookie: false,
      metricsToken: 'm',
    });
  });
  afterEach(async () => ctx.app.close());
  const H = { 'x-vantage-name': 'Tester' };
  it('answers liveness and readiness', async () => {
    expect((await ctx.app.inject({ url: '/healthz' })).json().status).toBe('ok');
    const r = (await ctx.app.inject({ url: '/readyz' })).json();
    expect(r).toMatchObject({ status: 'ready', storage: 'sqlite', schema: SCHEMA_VERSION });
  });
  it('sends security headers', async () => {
    const r = await ctx.app.inject({ url: '/healthz' });
    expect(r.headers['content-security-policy']).toContain("default-src 'self'");
    expect(r.headers['x-frame-options']).toBeTruthy();
  });
  it('refuses cross-site writes', async () => {
    const payload = { data: card };
    const bad = await ctx.app.inject({
      method: 'POST',
      url: '/api/cards',
      headers: { ...H, origin: 'https://evil.example', host: 'localhost' },
      payload,
    });
    expect(bad.statusCode).toBe(403);
    const ok = await ctx.app.inject({
      method: 'POST',
      url: '/api/cards',
      headers: { ...H, origin: 'http://localhost', host: 'localhost' },
      payload,
    });
    expect(ok.statusCode).toBe(200);
  });
  it('serves Prometheus metrics behind the token', async () => {
    expect((await ctx.app.inject({ url: '/metrics' })).statusCode).toBe(401);
    const r = await ctx.app.inject({ url: '/metrics', headers: { authorization: 'Bearer m' } });
    expect(r.body).toMatch(/vantage_records\{collection="cards"\} \d+/);
  });
  it('rejects malformed records with 422', async () => {
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/cards',
      headers: H,
      payload: { data: { ...card, status: 'nope' } },
    });
    expect(r.statusCode).toBe(422);
  });
});

describe('links stay consistent on write', () => {
  it('naming a card in a concept element adds the concept; deleting the card cleans every link', async () => {
    const { reconcileLinks } = await import('../server/src/links.js');
    const s = new Store(dir, {
      persistence: new SqlitePersistence(dir),
      validate: checkRecord,
      afterWrite: reconcileLinks,
    });
    const a = s.create('cards', card, 'T');
    const b = s.create('cards', { ...card, prereqs: [a.id] }, 'T');
    const con = s.create('concepts', { title: 'C', status: 'Drafted', elements: [] }, 'T');
    s.update(
      'concepts',
      con.id,
      { baseRev: 1, base: {}, set: { elements: [{ id: 'e', name: 'E', caps: [{ cardId: a.id, role: 'core' }] }] } },
      'T',
    );
    expect(s.get('cards', a.id)?.concepts).toEqual([con.id]);
    s.create('pigoals', { pi: '27Q1', title: 'G', priority: 'committed', krs: [], caps: [a.id] }, 'T');
    s.batch([{ op: 'delete', col: 'cards', id: a.id }], 'T');
    expect(s.get('cards', b.id)?.prereqs).toEqual([]);
    expect(s.get('concepts', con.id)?.elements[0].caps).toEqual([]);
    expect(s.list('pigoals')[0].caps).toEqual([]);
    await s.close();
  });
});

describe('first start', () => {
  it('creates the data directory when it does not exist yet', async () => {
    const fresh = path.join(dir, 'a', 'b');
    const s = new Store(fresh, { persistence: new SqlitePersistence(fresh) });
    s.create('cards', card, 'T');
    await s.close();
    expect(existsSync(path.join(fresh, 'vantage.db'))).toBe(true);
  });
});
