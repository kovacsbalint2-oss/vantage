import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
import { ApiError, Client } from '../web/src/api.js';
import type { Card } from '@vantage/shared';

/* The browser data layer against the real server: relative URLs go to a local port, cookies are kept per client. */
let dir = '',
  ctx: Awaited<ReturnType<typeof build>>,
  base = '';
const store = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
});
const realFetch = globalThis.fetch;
/** a client with its own cookie jar, as if it were a separate browser */
function browser(name = 'Tester') {
  const jar: string[] = [];
  const c = new Client();
  const f = async (url: string, init: RequestInit = {}) => {
    const headers = { ...(init.headers as Record<string, string>), cookie: jar.join('; ') };
    if (name !== undefined) headers['x-vantage-name'] = encodeURIComponent(name);
    const r = await realFetch(base + url, { ...init, headers });
    const set = r.headers.getSetCookie?.() || [];
    set.forEach(s => {
      const kv = s.split(';')[0];
      const k = kv.split('=')[0];
      const i = jar.findIndex(x => x.startsWith(`${k}=`));
      if (i >= 0) jar.splice(i, 1);
      if (!/=;|=$/.test(kv)) jar.push(kv);
    });
    return r;
  };
  return { c, run: <T>(fn: () => Promise<T>) => withFetch(f, fn) };
}
let chain = Promise.resolve();
/** the client calls the global fetch, so each call runs with its own browser's fetch */
function withFetch<T>(
  f: typeof fetch | ((u: string, i?: RequestInit) => Promise<Response>),
  fn: () => Promise<T>,
): Promise<T> {
  const run = chain.then(async () => {
    vi.stubGlobal('fetch', f);
    try {
      return await fn();
    } finally {
      vi.stubGlobal('fetch', realFetch);
    }
  });
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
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
  await ctx.app.listen({ port: 0, host: '127.0.0.1' });
  base = `http://127.0.0.1:${(ctx.app.server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await ctx.app.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('web data layer', () => {
  it('loads the workspace and keeps the name from local storage', async () => {
    store.set('vantage-name', 'Anna');
    const { c, run } = browser('Anna');
    await run(() => c.load());
    expect(c.ready).toBe(true);
    expect(c.data.cards.size).toBe(ctx.store.list('cards').length);
    expect(c.me).toMatchObject({ name: 'Anna', role: 'editor' });
    expect(c.canWrite).toBe(true);
  });

  it('merges edits of different fields and reports a conflict on the same field', async () => {
    const A = browser('Anna'),
      B = browser('Bob');
    await A.run(() => A.c.load());
    await B.run(() => B.c.load());
    await A.run(() => A.c.patch<Card>('cards', 'c01', { title: 'From Anna' }));
    // Bob still holds the old record: another field merges
    const merged = await B.run(() => B.c.patch<Card>('cards', 'c01', { status: 'dev' }));
    expect(merged).toMatchObject({ title: 'From Anna', status: 'dev' });
    // Bob changes the title Anna changed, from a stale copy → conflict with the details
    const stale = browser('Bob');
    await stale.run(() => stale.c.load());
    await A.run(() => A.c.patch<Card>('cards', 'c02', { title: 'Anna again' }));
    const err = await stale.run(() => stale.c.patch<Card>('cards', 'c02', { title: 'Bob too' })).catch(e => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(409);
    expect(err.conflicts[0]).toMatchObject({ field: 'title' });
  });

  it('polls other people’s changes, reloads when the feed is gone, and flags offline', async () => {
    const A = browser('Anna'),
      B = browser('Bob');
    await A.run(() => A.c.load());
    await B.run(() => B.c.load());
    const made = await A.run(() =>
      A.c.create<Card>('cards', {
        ...ctx.store.need('cards', 'c01'),
        id: undefined,
        title: 'New one',
      } as Partial<Card>),
    );
    await B.run(() => B.c.poll());
    expect(B.c.data.cards.get(made.id)?.title).toBe('New one');
    await A.run(() => A.c.remove('cards', made.id, 'test'));
    await B.run(() => B.c.poll());
    expect(B.c.data.cards.has(made.id)).toBe(false);
    B.c.seq = -5; // older than the feed → 410 → full reload
    await B.run(() => B.c.poll());
    expect(B.c.seq).toBe(ctx.store.seq);
    await withFetch(
      () => Promise.reject(new Error('network down')),
      () => B.c.poll(),
    );
    expect(B.c.offline).toBe(true);
    await B.run(() => B.c.poll());
    expect(B.c.offline).toBe(false);
  });

  it('moves several items in one batch', async () => {
    const A = browser('Anna');
    await A.run(() => A.c.load());
    const q = A.c.data.cards.get('c05')!.q;
    await A.run(() =>
      A.c.batch([
        { col: 'cards', id: 'c05', set: { q }, reason: 'same quarter', action: 'move' },
        { col: 'cards', id: 'c06', set: { status: 'ready' }, reason: 'ready' },
      ]),
    );
    expect(ctx.store.need('cards', 'c06').status).toBe('ready');
    expect(A.c.data.cards.get('c06')!.status).toBe('ready');
  });

  it('logs in as admin and out again; a reader cannot write', async () => {
    const A = browser('Anna');
    await A.run(() => A.c.load());
    await expect(A.run(() => A.c.login('wrong'))).rejects.toBeInstanceOf(ApiError);
    await A.run(() => A.c.login('pw'));
    expect(A.c.me.role).toBe('admin');
    await A.run(() => A.c.logout());
    expect(A.c.me.role).toBe('editor');
    A.c.me = { ...A.c.me, role: 'reader' };
    expect(A.c.canWrite).toBe(false);
  });
});
