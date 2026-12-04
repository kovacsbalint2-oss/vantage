import { useState } from 'react';
import { qLabel, type Proposal } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { toast, write } from '../ui';
const show = (v: unknown) => (v == null || v === '' ? '—' : Array.isArray(v) ? v.join(' · ') : String(v));
/** larger changes wait here; an admin applies (item by item) or rejects them; an applied proposal can be undone */
export function ProposalsView() {
  const a = useApi();
  const list = [...a.data.proposals.values()].sort((x, y) => y.createdAt.localeCompare(x.createdAt));
  const admin = a.me.role === 'admin';
  return (
    <section className="view">
      <h1>Proposals</h1>
      <p className="hint">
        Changes with a larger impact (for example a schedule change after a decision) wait here for an admin.
      </p>
      {list.map(p => (
        <ProposalCard key={p.id} p={p} admin={admin} />
      ))}
      {!list.length && <p className="empty">No proposal.</p>}
    </section>
  );
}
function ProposalCard({ p, admin }: { p: Proposal; admin: boolean }) {
  const [sel, setSel] = useState(p.items.map((i, k) => (i.sel ? k : -1)).filter(k => k >= 0));
  const act = async (x: 'apply' | 'reject' | 'undo') => {
    if (await write(() => api.req('POST', `/api/proposals/${p.id}/${x}`, x === 'apply' ? { sel } : {}))) {
      await api.poll();
      toast(x === 'apply' ? 'Applied.' : x === 'reject' ? 'Rejected.' : 'Undone.');
    }
  };
  return (
    <article className={`prop st-${p.status}`}>
      <div className="vrow">
        <h3>{p.title}</h3>
        <span className="sp" />
        <span className="tag">{p.status}</span>
      </div>
      <p>{p.summary}</p>
      <ul className="impact">
        {p.items.map((i, k) => {
          const c = api.data.cards.get(i.cardId);
          return (
            <li key={k}>
              <label>
                <input
                  type="checkbox"
                  disabled={!admin || p.status !== 'pending'}
                  checked={sel.includes(k)}
                  onChange={e => setSel(e.target.checked ? [...sel, k] : sel.filter(x => x !== k))}
                />{' '}
                <b>{c?.title || 'deleted item'}</b>{' '}
                {i.op === 'move' ? (
                  <>
                    {qLabel(i.from)} → {qLabel(i.to)}
                  </>
                ) : (
                  <>
                    <code>{i.field}</code>:{' '}
                    <span className="diff">
                      <del>{show(i.from)}</del> <ins>{show(i.to)}</ins>
                    </span>
                  </>
                )}{' '}
                <span className="hint">— {i.reason}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="hint">
        Created {new Date(p.createdAt).toLocaleString('en-GB')} by {p.createdBy}
        {p.decidedBy ? ` · ${p.status} by ${p.decidedBy}, ${new Date(p.decidedAt || '').toLocaleString('en-GB')}` : ''}
      </p>
      {admin && p.status === 'pending' && (
        <div className="vrow">
          <button type="button" className="btn sm pri" disabled={!sel.length} onClick={() => act('apply')}>
            Apply selected
          </button>
          <button type="button" className="btn sm" onClick={() => act('reject')}>
            Reject
          </button>
        </div>
      )}
      {admin && p.status === 'applied' && (
        <button type="button" className="btn sm" onClick={() => act('undo')}>
          Undo
        </button>
      )}
      {!admin && p.status === 'pending' && <p className="hint">An admin approves or rejects it.</p>}
    </article>
  );
}
