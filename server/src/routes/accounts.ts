import { type FastifyRequest } from 'fastify';
import { type Role } from '@vantage/shared';
import { WriteError } from '../store.js';
import { adminToken, checkPassword } from '../auth.js';
import type { Ctx } from './context.js';

/** Sign-in and sign-out (both modes), own password, account management for admins. */
export function registerAccounts(ctx: Ctx) {
  const { app, store, cfg, users, userOf, writer } = ctx;
  app.post('/api/login', async (r, rep) => {
    const pw = String((r.body as { password?: string })?.password || '');
    if (users) {
      const b = r.body as { email?: string };
      let u;
      try {
        u = users.login(String(b?.email || ''), pw);
      } catch (e) {
        await new Promise(res => setTimeout(res, 400));
        throw e;
      }
      rep.setCookie('vantage_session', users.token(u, cfg.secret), {
        path: '/',
        httpOnly: true,
        sameSite: 'strict',
        secure: cfg.secureCookie,
        maxAge: 7 * 24 * 3600,
      });
      store.logSystem(u.name, 'Signed in', u.email);
      return { role: u.role, mustChange: u.mustChange };
    }
    if (!cfg.adminHash || !checkPassword(pw, cfg.adminHash)) {
      await new Promise(res => setTimeout(res, 400));
      return rep.code(401).send({ error: 'Wrong password' });
    }
    rep.setCookie('vantage_admin', adminToken(cfg), {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: cfg.secureCookie,
      maxAge: 12 * 3600,
    });
    return { role: 'admin' };
  });
  app.post('/api/logout', async (_r, rep) => {
    rep.clearCookie('vantage_admin', { path: '/' });
    rep.clearCookie('vantage_session', { path: '/' });
    return { ok: true };
  });
  /* accounts: own password, and account management for admins */
  app.post('/api/me/password', async (r, rep) => {
    const u = userOf(r);
    if (!users || !u) throw new WriteError(400, 'Accounts are not enabled.');
    const b = (r.body || {}) as { current?: string; next?: string };
    const n = users.changePassword(u.id, String(b.current || ''), String(b.next || ''));
    rep.setCookie('vantage_session', users.token(n, cfg.secret), {
      path: '/',
      httpOnly: true,
      sameSite: 'strict',
      secure: cfg.secureCookie,
      maxAge: 7 * 24 * 3600,
    });
    store.logSystem(n.name, 'Password changed', '');
    return { ok: true };
  });
  const needUsers = (r: FastifyRequest) => {
    if (!users) throw new WriteError(404, 'Accounts are not enabled (AUTH_MODE=accounts).');
    return writer(r, true);
  };
  app.get('/api/users', async r => {
    needUsers(r);
    return users!.all();
  });
  app.post('/api/users', async r => {
    const by = needUsers(r);
    const b = (r.body || {}) as { email?: string; name?: string; role?: Role };
    const out = users!.create(String(b.email || ''), String(b.name || ''), (b.role || 'editor') as Role);
    store.logSystem(by, 'Account created', `${out.user.email} (${out.user.role})`);
    return out;
  });
  app.patch('/api/users/:id', async r => {
    const by = needUsers(r);
    const b = (r.body || {}) as { name?: string; role?: Role; disabled?: boolean; reset?: boolean };
    const out = users!.update((r.params as { id: string }).id, b);
    store.logSystem(by, 'Account changed', `${out.user.email}: ${Object.keys(b).join(', ')}`);
    return out;
  });
}
