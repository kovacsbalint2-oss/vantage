import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import type { Role } from '@vantage/shared';
import { checkPassword, hashPassword, sign, verify } from './auth.js';
import { WriteError } from './store.js';
/** Accounts mode (AUTH_MODE=accounts): everyone signs in with e-mail and password; the role comes from the account.
 *  Accounts live in DATA_DIR/users.json, apart from the workspace data, so exports and the change feed never carry password hashes.
 *  A session is a signed cookie with the account id and a version number; changing the password or disabling the account ends all sessions. */
export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  hash: string;
  disabled: boolean;
  ver: number;
  mustChange: boolean;
  createdAt: string;
  lastLogin?: string;
}
export type PublicUser = Omit<User, 'hash' | 'ver'>;
const pub = ({ hash: _h, ver: _v, ...u }: User): PublicUser => u;
export const tempPassword = () => randomBytes(9).toString('base64url');
const normEmail = (e: string) =>
  String(e || '')
    .trim()
    .toLowerCase();
const okEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const MIN_PW = 10;
export class Users {
  private list: User[];
  private file: string;
  private fails = new Map<string, { n: number; until: number }>();
  constructor(dir: string) {
    this.file = path.join(dir, 'users.json');
    this.list = existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) : [];
  }
  private save() {
    const tmp = `${this.file}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.list, null, 1), { mode: 0o600 });
    renameSync(tmp, this.file);
  }
  get count() {
    return this.list.length;
  }
  all(): PublicUser[] {
    return this.list.map(pub).sort((a, b) => a.name.localeCompare(b.name));
  }
  byId(id: string) {
    return this.list.find(u => u.id === id);
  }
  private admins() {
    return this.list.filter(u => u.role === 'admin' && !u.disabled);
  }
  create(email: string, name: string, role: Role, password = tempPassword(), mustChange = true) {
    const e = normEmail(email);
    if (!okEmail(e)) throw new WriteError(400, 'Give a valid e-mail address.');
    if (this.list.some(u => u.email === e)) throw new WriteError(409, 'An account with this e-mail already exists.');
    if (!['reader', 'editor', 'admin'].includes(role))
      throw new WriteError(400, 'Role must be reader, editor or admin.');
    const u: User = {
      id: `u${randomBytes(6).toString('base64url')}`,
      email: e,
      name: String(name || e.split('@')[0])
        .trim()
        .slice(0, 80),
      role,
      hash: hashPassword(password),
      disabled: false,
      ver: 1,
      mustChange,
      createdAt: new Date().toISOString(),
    };
    this.list.push(u);
    this.save();
    return { user: pub(u), password };
  }
  /** first admin from the environment (ADMIN_EMAIL + ADMIN_PASSWORD or ADMIN_PASSWORD_HASH), only when there is no account yet */
  bootstrap(email: string, hash: string) {
    if (this.list.length) return;
    const e = normEmail(email);
    if (!okEmail(e) || !hash)
      throw new Error(
        'AUTH_MODE=accounts needs ADMIN_EMAIL and ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) for the first admin.',
      );
    this.list.push({
      id: `u${randomBytes(6).toString('base64url')}`,
      email: e,
      name: e.split('@')[0],
      role: 'admin',
      hash,
      disabled: false,
      ver: 1,
      mustChange: false,
      createdAt: new Date().toISOString(),
    });
    this.save();
  }
  update(id: string, p: { name?: string; role?: Role; disabled?: boolean; reset?: boolean }) {
    const u = this.byId(id);
    if (!u) throw new WriteError(404, 'No such account.');
    const losesAdmin = u.role === 'admin' && !u.disabled && ((p.role && p.role !== 'admin') || p.disabled === true);
    if (losesAdmin && this.admins().length <= 1) throw new WriteError(409, 'Keep at least one active admin.');
    if (p.name !== undefined) u.name = String(p.name).trim().slice(0, 80) || u.name;
    if (p.role) {
      if (!['reader', 'editor', 'admin'].includes(p.role))
        throw new WriteError(400, 'Role must be reader, editor or admin.');
      u.role = p.role;
    }
    if (p.disabled !== undefined) {
      u.disabled = !!p.disabled;
      u.ver++;
    }
    let password: string | undefined;
    if (p.reset) {
      password = tempPassword();
      u.hash = hashPassword(password);
      u.mustChange = true;
      u.ver++;
    }
    this.save();
    return { user: pub(u), password };
  }
  /** e-mail + password; five failures lock the address for five minutes */
  login(email: string, password: string) {
    const e = normEmail(email);
    const f = this.fails.get(e);
    if (f && f.until > Date.now()) throw new WriteError(429, 'Too many attempts. Try again in a few minutes.');
    const u = this.list.find(x => x.email === e);
    if (!u || u.disabled || !checkPassword(String(password || ''), u.hash)) {
      const n = (f?.n || 0) + 1;
      this.fails.set(e, { n, until: n >= 5 ? Date.now() + 5 * 60e3 : 0 });
      throw new WriteError(401, 'Wrong e-mail or password.');
    }
    this.fails.delete(e);
    u.lastLogin = new Date().toISOString();
    this.save();
    return u;
  }
  changePassword(id: string, current: string, next: string) {
    const u = this.byId(id);
    if (!u || !checkPassword(String(current || ''), u.hash))
      throw new WriteError(400, 'The current password is wrong.');
    if (String(next || '').length < MIN_PW) throw new WriteError(400, `Use at least ${MIN_PW} characters.`);
    if (next === current) throw new WriteError(400, 'Choose a new password.');
    u.hash = hashPassword(next);
    u.mustChange = false;
    u.ver++;
    this.save();
    return u;
  }
  token(u: User, secret: string, hours = 24 * 7) {
    return sign(`u|${u.id}|${u.ver}|${Date.now() + hours * 3600e3}`, secret);
  }
  fromToken(token: string | undefined, secret: string): User | undefined {
    const v = verify(token, secret);
    if (!v) return undefined;
    const [k, id, ver, exp] = v.split('|');
    if (k !== 'u' || +exp < Date.now()) return undefined;
    const u = this.byId(id);
    return u && !u.disabled && u.ver === +ver ? u : undefined;
  }
}
