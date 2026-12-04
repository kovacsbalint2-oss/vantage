import { useEffect, useState } from 'react';
import { api } from '../api';
import { useApi } from '../useApi';
import { openModal, toast, write } from '../ui';
import { AdminTools } from './AdminTools';
import { DataTools } from './DataTools';
import { adminDsLink } from './DesignSystem';
import { UsersAdmin } from './Accounts';

export function AdminView() {
  const a = useApi();
  const [s, setS] = useState<string[] | null>(null);
  const load = () =>
    api
      .req<string[]>('GET', '/api/admin/snapshots')
      .then(setS)
      .catch(e => toast(e.message));
  useEffect(() => {
    if (a.me.role === 'admin') load();
  }, [a.me.role]);
  if (a.me.role !== 'admin')
    return (
      <section className="view">
        <h1>Admin</h1>
        <p>Log in as admin from the menu.</p>
      </section>
    );
  return (
    <section className="view">
      <h1>Admin</h1>
      <h2>Snapshots</h2>
      <p className="hint">A snapshot is taken every day, and before every restore.</p>
      <p>
        <button
          type="button"
          className="btn sm"
          onClick={async () => {
            await write(() => api.req('POST', '/api/admin/snapshots'));
            load();
            toast('Snapshot taken.');
          }}
        >
          Take a snapshot now
        </button>{' '}
        <a className="btn sm ghost" href="/api/admin/export">
          Export all data (JSON)
        </a>
      </p>
      <ul className="trash">
        {(s || []).map(n => (
          <li key={n}>
            <code>{n}</code>
            <button
              type="button"
              className="btn sm"
              onClick={async () => {
                const ok = await openModal<boolean>(close => (
                  <div>
                    <h3>Restore {n}?</h3>
                    <p>
                      The current state is saved as a snapshot first. Everyone sees the restored data on their next
                      refresh.
                    </p>
                    <div className="acts">
                      <button className="btn ghost" onClick={() => close(false)}>
                        Cancel
                      </button>
                      <button className="btn pri" onClick={() => close(true)}>
                        Restore
                      </button>
                    </div>
                  </div>
                ));
                if (!ok) return;
                await write(() => api.req('POST', `/api/admin/snapshots/${encodeURIComponent(n)}/restore`));
                await api.load();
                toast('Restored.');
              }}
            >
              Restore
            </button>
          </li>
        ))}
      </ul>
      <UsersAdmin />
      <DataTools />
      <h2>Mockups</h2>
      {adminDsLink()}
      <AdminTools />
    </section>
  );
}
