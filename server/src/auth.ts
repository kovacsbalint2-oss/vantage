import { createHmac, scryptSync, timingSafeEqual, randomBytes } from 'node:crypto';
import type { Role } from '@vantage/shared';
/** Roles: editor (everyone, when WRITE_ACCESS=all), reader (everyone, when WRITE_ACCESS=admin), admin (after admin login).
 *  The admin session is a signed cookie; the password is checked with scrypt and never leaves the server. */
export interface AuthCfg {
  writeAccess: 'all' | 'admin';
  adminHash: string;
  secret: string;
}
export function hashPassword(pw: string, salt = randomBytes(16).toString('hex')) {
  return `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
}
export function checkPassword(pw: string, stored: string) {
  const [salt, h] = stored.split(':');
  if (!salt || !h) return false;
  const a = Buffer.from(h, 'hex'),
    b = scryptSync(pw, salt, 32);
  return a.length === b.length && timingSafeEqual(a, b);
}
export const sign = (v: string, secret: string) => `${v}.${createHmac('sha256', secret).update(v).digest('base64url')}`;
export function verify(token: string | undefined, secret: string): string | null {
  if (!token) return null;
  const i = token.lastIndexOf('.');
  if (i < 0) return null;
  const v = token.slice(0, i);
  const want = Buffer.from(sign(v, secret)),
    got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got) ? v : null;
}
export function roleOf(adminCookie: string | undefined, cfg: AuthCfg): Role {
  const v = verify(adminCookie, cfg.secret);
  if (v) {
    const [kind, exp] = v.split('|');
    if (kind === 'admin' && +exp > Date.now()) return 'admin';
  }
  return cfg.writeAccess === 'all' ? 'editor' : 'reader';
}
export const adminToken = (cfg: AuthCfg, hours = 12) => sign(`admin|${Date.now() + hours * 3600e3}`, cfg.secret);
