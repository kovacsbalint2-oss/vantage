import { useEffect, useState } from 'react';
import { TrashItem } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { toast, write } from '../ui';

export function TrashView() {
  const a = useApi();
  const [t, setT] = useState<TrashItem[] | null>(null);
  const load = () =>
    api
      .trash()
      .then(setT)
      .catch(e => toast(e.message));
  const seq = api.seq; // reload when the change feed moves
  useEffect(() => {
    load();
  }, [seq]);
  return (
    <section className="view">
      <h1>Trash</h1>
      <p className="hint">Deleted items stay here until an admin removes them for good.</p>
      <ul className="trash">
        {(t || []).map(x => (
          <li key={x.id}>
            <b>{String(x.rec.title ?? x.rec.name ?? x.rec.id)}</b>{' '}
            <span className="hint">
              {x.col} · deleted {new Date(x.at).toLocaleString('en-GB')} by {x.by}
            </span>
            {a.canWrite && (
              <button
                type="button"
                className="btn sm"
                onClick={async () => {
                  const r = await write(() => api.restore(x.id), 'restoring');
                  if (r) {
                    toast('Restored.');
                    load();
                  }
                }}
              >
                Restore
              </button>
            )}
            {a.me.role === 'admin' && (
              <button
                type="button"
                className="btn sm danger"
                onClick={async () => {
                  if (!confirm('Delete for good? This cannot be undone.')) return;
                  await write(() => api.req('DELETE', `/api/trash/${x.id}`), 'deleting');
                  load();
                }}
              >
                Delete for good
              </button>
            )}
          </li>
        ))}
        {t && !t.length && <li className="hint">The trash is empty.</li>}
      </ul>
    </section>
  );
}
