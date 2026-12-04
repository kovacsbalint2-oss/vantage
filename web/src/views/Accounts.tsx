import { useEffect, useState } from 'react';
import type { Role } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { openModal, toast } from '../ui';

/** accounts mode (AUTH_MODE=accounts): sign-in page, own password, account management for admins */
export function SignIn() {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setErr('');
    try {
      await api.login(String(f.get('p') || ''), String(f.get('e') || ''));
    } catch (x) {
      setErr((x as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="signin">
      <form onSubmit={go} aria-labelledby="si-h">
        <span className="logo" aria-hidden="true">
          V
        </span>
        <h1 id="si-h">Sign in to Vantage</h1>
        <label className="field">
          E-mail
          <input name="e" type="email" autoComplete="username" required autoFocus />
        </label>
        <label className="field">
          Password
          <input name="p" type="password" autoComplete="current-password" required />
        </label>
        {err && (
          <p className="warnline" role="alert">
            {err}
          </p>
        )}
        <button className="btn pri" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="hint">No account yet? Ask an admin of this workspace.</p>
      </form>
    </main>
  );
}
export async function changePassword(forced = false) {
  await openModal(close => <PwForm forced={forced} done={() => close()} />);
}
function PwForm({ forced, done }: { forced: boolean; done: () => void }) {
  const [err, setErr] = useState('');
  const go = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const next = String(f.get('n') || '');
    if (next !== String(f.get('n2') || '')) {
      setErr('The two new passwords differ.');
      return;
    }
    try {
      await api.req('POST', '/api/me/password', { current: String(f.get('c') || ''), next });
      await api.refreshMe();
      toast('Password changed. Other sessions are signed out.');
      done();
    } catch (x) {
      setErr((x as Error).message);
    }
  };
  return (
    <form onSubmit={go}>
      <h3>{forced ? 'Choose your own password' : 'Change password'}</h3>
      {forced && <p className="hint">You signed in with a temporary password. Choose your own before you continue.</p>}
      <label className="field">
        Current password
        <input name="c" type="password" autoComplete="current-password" required autoFocus />
      </label>
      <label className="field">
        New password <span className="hint">at least 10 characters</span>
        <input name="n" type="password" autoComplete="new-password" minLength={10} required />
      </label>
      <label className="field">
        New password again
        <input name="n2" type="password" autoComplete="new-password" minLength={10} required />
      </label>
      {err && (
        <p className="warnline" role="alert">
          {err}
        </p>
      )}
      <div className="acts">
        {!forced && (
          <button type="button" className="btn ghost" onClick={done}>
            Cancel
          </button>
        )}
        <button className="btn pri">Change password</button>
      </div>
    </form>
  );
}
export async function accountMenu() {
  await openModal(close => (
    <div>
      <h3>{api.me.name}</h3>
      <p className="hint">
        {api.me.email} · {api.me.role}
      </p>
      <div className="acts">
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            close();
            changePassword();
          }}
        >
          Change password
        </button>
        <button
          type="button"
          className="btn pri"
          onClick={() => {
            close();
            api.logout();
          }}
        >
          Sign out
        </button>
      </div>
    </div>
  ));
}
/** forces a new password after a temporary one */
export function useForcedPassword() {
  const a = useApi();
  useEffect(() => {
    if (a.me.mustChange) changePassword(true);
  }, [a.me.mustChange]);
}

type U = {
  id: string;
  email: string;
  name: string;
  role: Role;
  disabled: boolean;
  mustChange: boolean;
  createdAt: string;
  lastLogin?: string;
};
const showPw = (email: string, pw: string) =>
  openModal(close => (
    <div>
      <h3>Temporary password</h3>
      <p>
        Give this password to <b>{email}</b> through a safe channel. It is shown only now; they choose their own at the
        first sign-in.
      </p>
      <p className="pwbox">
        <code>{pw}</code>
      </p>
      <div className="acts">
        <button
          type="button"
          className="btn"
          onClick={() =>
            navigator.clipboard.writeText(pw).then(
              () => toast('Copied.'),
              () => toast('Select and copy it by hand.'),
            )
          }
        >
          Copy
        </button>
        <button type="button" className="btn pri" onClick={() => close()}>
          Done
        </button>
      </div>
    </div>
  ));
export function UsersAdmin() {
  const a = useApi();
  return a.me.auth === 'accounts' ? <AccountList /> : null;
}

type NewAccount = { email: string; name: string; role: Role };
/** asks for e-mail, name and role of a new account */
function askNewAccount() {
  return openModal<NewAccount>(close => (
    <form
      onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        close({ email: String(f.get('e')), name: String(f.get('n')), role: String(f.get('r')) as Role });
      }}
    >
      <h3>New account</h3>
      <label className="field">
        E-mail
        <input name="e" type="email" required autoFocus />
      </label>
      <label className="field">
        Name <span className="hint">shown in the log</span>
        <input name="n" required maxLength={80} />
      </label>
      <label className="field">
        Role
        <select name="r" defaultValue="editor">
          <option value="reader">Reader — can read everything</option>
          <option value="editor">Editor — can change the plan</option>
          <option value="admin">Admin — also approves, runs AI, manages accounts</option>
        </select>
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button className="btn pri">Create account</button>
      </div>
    </form>
  ));
}

/** accounts of the workspace with role changes, password reset and disabling */
/** state and actions of AccountList */
function useAccountListState() {
  const a = useApi();
  const [list, setList] = useState<U[] | null>(null);
  const load = () => api.req<U[]>('GET', '/api/users').then(setList, e => toast((e as Error).message));
  useEffect(() => {
    load();
  }, []);
  const add = async () => {
    const v = await askNewAccount();
    if (!v) return;
    try {
      const r = await api.req<{ user: U; password: string }>('POST', '/api/users', v);
      await showPw(r.user.email, r.password);
      load();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const upd = async (u: U, p: Partial<U> & { reset?: boolean }) => {
    try {
      const r = await api.req<{ user: U; password?: string }>('PATCH', `/api/users/${u.id}`, p);
      if (r.password) await showPw(u.email, r.password);
      else toast('Saved.');
      load();
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return { a, list, add, upd };
}
type AccountListState = ReturnType<typeof useAccountListState>;

function AccountList() {
  const state = useAccountListState();
  const { list, add } = state;
  return (
    <>
      <h2>Accounts</h2>
      <p className="hint">
        Everyone signs in. Readers read, editors change the plan, admins also approve proposals, run AI features and
        manage accounts. Disabling an account or resetting its password signs it out everywhere.
      </p>
      <div className="vrow">
        <span className="sp" />
        <button type="button" className="btn sm pri" onClick={add}>
          + Account
        </button>
      </div>
      {list && (
        <div className="tw">
          <table className="xtab">
            <thead>
              <tr>
                <th>Name</th>
                <th>E-mail</th>
                <th>Role</th>
                <th>Last sign-in</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map(u => (
                <AccountRow state={state} key={u.id} u={u} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/** one account with its role, last sign-in and actions */
function AccountRow({ state, u }: { state: AccountListState; u: U }) {
  const { a, upd } = state;
  return (
    <tr key={u.id} className={u.disabled ? 'off' : ''}>
      <td>
        {u.name}
        {u.id && u.email === a.me.email && <span className="hint"> (you)</span>}
      </td>
      <td>{u.email}</td>
      <td>
        <select
          aria-label={`Role of ${u.name}`}
          value={u.role}
          disabled={u.disabled}
          onChange={e => upd(u, { role: e.target.value as Role })}
        >
          <option value="reader">Reader</option>
          <option value="editor">Editor</option>
          <option value="admin">Admin</option>
        </select>
      </td>
      <td>
        {u.disabled
          ? 'Disabled'
          : u.lastLogin
            ? new Date(u.lastLogin).toLocaleString('en-GB')
            : u.mustChange
              ? 'Not yet (temporary password)'
              : '—'}
      </td>
      <td className="acts-cell">
        <button type="button" className="btn sm ghost" onClick={() => upd(u, { reset: true })}>
          Reset password
        </button>
        <button type="button" className="btn sm ghost" onClick={() => upd(u, { disabled: !u.disabled })}>
          {u.disabled ? 'Enable' : 'Disable'}
        </button>
      </td>
    </tr>
  );
}
