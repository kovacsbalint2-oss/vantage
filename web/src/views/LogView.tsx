import { useEffect, useState } from 'react';
import { LogEntry } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { toast } from '../ui';
import { openCard } from './CardDrawer';

const FIL: [string, string][] = [
  ['', 'All'],
  ['cards', 'Roadmap'],
  ['concepts', 'Concepts'],
  ['decisions', 'Decisions'],
  ['strategy', 'Strategy'],
  ['system', 'System'],
];
export function LogView() {
  useApi();
  const [col, setCol] = useState('');
  const [l, setL] = useState<LogEntry[] | null>(null);
  const [q, setQ] = useState('');
  const seq = api.seq; // reload when the change feed moves
  useEffect(() => {
    api
      .log(col ? { col } : {})
      .then(setL)
      .catch(e => toast(e.message));
  }, [col, seq]);
  const show = (v: unknown) =>
    v == null || v === ''
      ? '—'
      : typeof v === 'string'
        ? v
        : Array.isArray(v) && v.every(x => typeof x === 'string')
          ? v.join(', ')
          : JSON.stringify(v);
  const rows = (l || []).filter(
    e => !q || `${e.title} ${e.by} ${e.reason || ''}`.toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <section className="view">
      <h1>Log</h1>
      <div className="tools">
        {FIL.map(([v, t]) => (
          <button type="button" key={v} className={`chipbtn${col === v ? ' on' : ''}`} onClick={() => setCol(v)}>
            {t}
          </button>
        ))}
        <input
          type="search"
          className="search"
          placeholder="Search the log"
          value={q}
          onChange={e => setQ(e.target.value)}
          aria-label="Search the log"
        />
      </div>
      {!l ? (
        <p className="hint">Loading…</p>
      ) : (
        <ol className="log">
          {rows.map(e => (
            <li key={e.id}>
              <div className="lm">
                <span>{new Date(e.at).toLocaleString('en-GB')}</span>
                <b>{e.by}</b>
                <span className="tag">{e.action}</span>
              </div>
              <div>
                {e.col === 'cards' && api.data.cards.has(e.recId) ? (
                  <button type="button" className="linkish" onClick={() => openCard(e.recId)}>
                    {e.title}
                  </button>
                ) : (
                  <b>{e.title}</b>
                )}
                {e.reason && <span> — {e.reason}</span>}
                {e.changes && (
                  <ul className="chg">
                    {e.changes.map(c => (
                      <li key={c.field}>
                        <code>{c.field}</code>: {show(c.from).slice(0, 120)} → {show(c.to).slice(0, 120)}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
          {!rows.length && <li className="hint">No entries.</li>}
        </ol>
      )}
    </section>
  );
}
