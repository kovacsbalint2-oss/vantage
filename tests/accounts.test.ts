import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
let dir = '',
  ctx: Awaited<ReturnType<typeof build>>;
const inj = (o: Parameters<typeof ctx.app.inject>[0]) => ctx.app.inject(o);
const signIn = async (email: string, password: string) => {
  const r = await inj({ method: 'POST', url: '/api/login', payload: { email, password } });
  const ck = r.cookies.find(c => c.name === 'vantage_session');
  return { r, h: ck ? { cookie: `${ck.name}=${ck.value}` } : {} };
};
beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'vantage-'));
  ctx = await build({
    dataDir: dir,
    writeAccess: 'all',
    adminHash: hashPassword('admin-password'),
    secret: 's',
    seed: 'sample',
    secureCookie: false,
    authMode: 'accounts',
    adminEmail: 'Boss@Example.com',
  });
});
afterEach(async () => {
  await ctx.app.close();
  rmSync(dir, { recursive: true, force: true });
});
describe('accounts mode', () => {
  it('hides everything until sign-in', async () => {
    expect((await inj({ method: 'GET', url: '/api/data' })).statusCode).toBe(401);
    expect((await inj({ method: 'GET', url: '/api/me' })).json()).toMatchObject({ auth: 'accounts', signedIn: false });
    expect((await signIn('boss@example.com', 'nope')).r.statusCode).toBe(401);
    const { h } = await signIn('boss@example.com', 'admin-password');
    expect((await inj({ method: 'GET', url: '/api/me', headers: h })).json()).toMatchObject({
      role: 'admin',
      name: 'boss',
      signedIn: true,
    });
    expect((await inj({ method: 'GET', url: '/api/data', headers: h })).statusCode).toBe(200);
  });
  it('admin creates accounts; roles decide writes; the name in the log comes from the account', async () => {
    const { h } = await signIn('boss@example.com', 'admin-password');
    const ed = (
      await inj({
        method: 'POST',
        url: '/api/users',
        headers: h,
        payload: { email: 'eva@example.com', name: 'Éva', role: 'editor' },
      })
    ).json();
    expect(ed.password.length).toBeGreaterThan(8);
    const rd = (
      await inj({
        method: 'POST',
        url: '/api/users',
        headers: h,
        payload: { email: 'rob@example.com', name: 'Rob', role: 'reader' },
      })
    ).json();
    expect(
      (await inj({ method: 'POST', url: '/api/users', headers: h, payload: { email: 'eva@example.com' } })).statusCode,
    ).toBe(409);
    const e = await signIn('eva@example.com', ed.password);
    expect(e.r.json().mustChange).toBe(true);
    expect((await inj({ method: 'GET', url: '/api/users', headers: e.h })).statusCode).toBe(403);
    const c = (await inj({ method: 'GET', url: '/api/data', headers: e.h })).json().cols.cards.c01;
    const w = await inj({
      method: 'PATCH',
      url: '/api/cards/c01',
      headers: { ...e.h, 'x-vantage-name': 'Someone else' },
      payload: { baseRev: c.rev, base: { title: c.title }, set: { title: 'By Éva' } },
    });
    expect(w.statusCode).toBe(200);
    const log = (await inj({ method: 'GET', url: '/api/log', headers: e.h })).json();
    expect(JSON.stringify(log)).toContain('Éva');
    expect(JSON.stringify(log)).not.toContain('Someone else');
    const r = await signIn('rob@example.com', rd.password);
    const c2 = ctx.store.get('cards', 'c01')!;
    expect(
      (
        await inj({
          method: 'PATCH',
          url: '/api/cards/c01',
          headers: r.h,
          payload: { baseRev: c2.rev, base: {}, set: { title: 'x' } },
        })
      ).statusCode,
    ).toBe(403);
  });
  it('password change, reset and disable end old sessions; the last admin stays', async () => {
    const { h } = await signIn('boss@example.com', 'admin-password');
    const ed = (
      await inj({
        method: 'POST',
        url: '/api/users',
        headers: h,
        payload: { email: 'eva@example.com', role: 'editor' },
      })
    ).json();
    const e = await signIn('eva@example.com', ed.password);
    expect(
      (
        await inj({
          method: 'POST',
          url: '/api/me/password',
          headers: e.h,
          payload: { current: ed.password, next: 'short' },
        })
      ).statusCode,
    ).toBe(400);
    const ch = await inj({
      method: 'POST',
      url: '/api/me/password',
      headers: e.h,
      payload: { current: ed.password, next: 'a-long-new-password' },
    });
    expect(ch.statusCode).toBe(200);
    expect((await inj({ method: 'GET', url: '/api/data', headers: e.h })).statusCode).toBe(401); // old cookie ended
    const e2 = await signIn('eva@example.com', 'a-long-new-password');
    expect(e2.r.json().mustChange).toBe(false);
    await inj({ method: 'PATCH', url: `/api/users/${ed.user.id}`, headers: h, payload: { disabled: true } });
    expect((await inj({ method: 'GET', url: '/api/data', headers: e2.h })).statusCode).toBe(401);
    expect((await signIn('eva@example.com', 'a-long-new-password')).r.statusCode).toBe(401);
    const boss = (await inj({ method: 'GET', url: '/api/users', headers: h }))
      .json()
      .find((u: { role: string }) => u.role === 'admin');
    expect(
      (await inj({ method: 'PATCH', url: `/api/users/${boss.id}`, headers: h, payload: { role: 'editor' } }))
        .statusCode,
    ).toBe(409);
    const reset = (
      await inj({
        method: 'PATCH',
        url: `/api/users/${ed.user.id}`,
        headers: h,
        payload: { disabled: false, reset: true },
      })
    ).json();
    expect((await signIn('eva@example.com', reset.password)).r.statusCode).toBe(200);
  });
  it('locks an address after five wrong passwords; hashes never reach the API or the data file', async () => {
    for (let i = 0; i < 5; i++) await signIn('boss@example.com', 'wrong');
    expect((await signIn('boss@example.com', 'admin-password')).r.statusCode).toBe(429);
    expect(JSON.stringify(ctx.store.dump())).not.toContain('admin-password');
    const raw = readFileSync(path.join(dir, 'users.json'), 'utf8');
    expect(raw).not.toContain('admin-password');
  });
});
