import { useEffect, useState } from 'react';
import { decisionDue, decisionLate, decisionOpen, decisionPriority, qLabel } from '@vantage/shared';
import { useApi } from '../../useApi';
import { openDecision } from './open';

export function Cell({ v, onSave, ro }: { v: string; onSave: (t: string) => void; ro: boolean }) {
  const [t, setT] = useState(v);
  useEffect(() => setT(v), [v]);
  return ro ? (
    <span>{v || '—'}</span>
  ) : (
    <textarea
      className="cellin"
      rows={2}
      value={t}
      onChange={e => setT(e.target.value)}
      onBlur={() => {
        if (t.trim() !== v) onSave(t.trim());
      }}
      aria-label="Edit"
    />
  );
}

export function DecTable() {
  const a = useApi();
  const [q, setQ] = useState('');
  const [st, setSt] = useState('open');
  const [mk, setMk] = useState('');
  const makers = [...new Set([...a.data.decisions.values()].map(d => d.maker).filter(Boolean))];
  const list = [...a.data.decisions.values()].filter(
    d =>
      (st === 'all' || (st === 'open' ? decisionOpen(d) : !decisionOpen(d))) &&
      (!mk || d.maker === mk) &&
      (!q || `${d.title} ${d.subject}`.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <>
      <div className="tools">
        <input
          type="search"
          className="search"
          placeholder="Search decisions"
          value={q}
          onChange={e => setQ(e.target.value)}
          aria-label="Search decisions"
        />
        <select value={st} onChange={e => setSt(e.target.value)} aria-label="Status">
          <option value="open">open</option>
          <option value="closed">closed</option>
          <option value="all">all</option>
        </select>
        <select value={mk} onChange={e => setMk(e.target.value)} aria-label="Decision maker">
          <option value="">all decision makers</option>
          {makers.map(m => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>
      <table className="tbl">
        <thead>
          <tr>
            <th>Decision</th>
            <th>Decision maker</th>
            <th>Wanted</th>
            <th>Needed by</th>
            <th>Priority</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {list.map(d => {
            const due = decisionDue(d, a.data.cards),
              p = decisionPriority(d, a.data.cards);
            return (
              <tr key={d.id}>
                <td>
                  <button type="button" className="linkish" onClick={() => openDecision(d.id)}>
                    {d.title}
                  </button>
                  {decisionLate(d, a.data.cards) && <div className="warnline">Late</div>}
                </td>
                <td>{d.maker || '—'}</td>
                <td>{d.want ? qLabel(d.want) : '—'}</td>
                <td>{due.q ? qLabel(due.q) : '—'}</td>
                <td>
                  <span className={`prio p-${p.level.toLowerCase()}`} title={p.why.join('; ')}>
                    {p.level}
                  </span>
                </td>
                <td>{d.status}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </>
  );
}
