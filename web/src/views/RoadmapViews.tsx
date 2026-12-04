import { useState } from 'react';
import { STATUS, isQ, qAdd, qIdx, qLabel, qNow, qRange, type Card } from '@vantage/shared';
import { useApi } from '../useApi';
import { openCard } from './CardDrawer';
import { conceptLink } from './Concepts';

const halfOf = (q: string) => `${q.slice(0, 2)}H${+q[3] <= 2 ? 1 : 2}`;
const halfL = (h: string) => `20${h.slice(0, 2)} H${h[3]}`;
const Chip = ({ c }: { c: Card }) => (
  <button
    type="button"
    className={`chip s-${c.status}${c.kind === 'moment' ? ' mo' : ''}`}
    onClick={() => openCard(c.id)}
    title={`${qLabel(c.q)} · ${STATUS.find(s => s.id === c.status)?.label}`}
  >
    {c.kind === 'moment' ? '◆ ' : ''}
    {c.title}
  </button>
);
/** concepts in priority order (also the ones without items), items grouped into half-years; filter by strategic goal */
export function StrategicView() {
  const a = useApi();
  const [goal, setGoal] = useState('');
  const goals = a.data.strategy.get('main')?.goals || [];
  const cards = [...a.data.cards.values()].filter(c => c.kind !== 'moment' && (!goal || c.goal === goal));
  const hs = [
    ...new Set(
      cards
        .map(c => c.q)
        .filter(isQ)
        .map(halfOf),
    ),
  ].sort();
  const cons = [...a.data.concepts.values()].sort((x, y) => x.priority - y.priority);
  const rows: [string, string, Card[]][] = cons
    .map(k => [k.id, k.title, cards.filter(c => c.concepts[0] === k.id)] as [string, string, Card[]])
    .concat([['', 'No concept', cards.filter(c => !c.concepts.length)]]);
  return (
    <>
      <div className="tools">
        <label className="field inline">
          Strategic goal
          <select value={goal} onChange={e => setGoal(e.target.value)}>
            <option value="">all</option>
            {goals.map(g => (
              <option key={g.id} value={g.id}>
                {g.id} — {g.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="tw">
        <table className="tbl sv">
          <thead>
            <tr>
              <th>Concept (priority order)</th>
              {hs.map(h => (
                <th key={h}>{halfL(h)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows
              .filter(r => r[0] || r[2].length)
              .map(([k, t, cs], i) => (
                <tr key={k || 'none'}>
                  <th scope="row">
                    {k ? (
                      <>
                        <span className="hint">#{i + 1}</span> <a href={conceptLink(k)}>{t}</a>
                      </>
                    ) : (
                      t
                    )}
                    {k && !cs.length && <div className="hint">no roadmap item yet</div>}
                  </th>
                  {hs.map(h => (
                    <td key={h}>
                      {cs
                        .filter(c => halfOf(c.q) === h)
                        .map(c => (
                          <Chip key={c.id} c={c} />
                        ))}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
/** the work before delivery: backlog, pre-discovery, discovery and ready items, lane by quarter */
export function DiscoveryView() {
  const a = useApi();
  const pre = new Set(['backlog', 'pre', 'discovery', 'ready']);
  const cards = [...a.data.cards.values()].filter(c => c.kind !== 'moment' && pre.has(c.status));
  const qs = [...new Set(cards.map(c => c.q))].filter(isQ).sort((x, y) => qIdx(x) - qIdx(y));
  const lanes = [...a.data.lanes.values()].sort((x, y) => x.order - y.order);
  return (
    <>
      <p className="hint">
        Items that are not yet in development. A discovery that runs late shows its quarter in red.
      </p>
      <div className="tw">
        <table className="tbl sv">
          <thead>
            <tr>
              <th>Lane</th>
              {qs.map(q => (
                <th key={q}>{qLabel(q)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lanes.map(l => (
              <tr key={l.id}>
                <th scope="row">{l.name}</th>
                {qs.map(q => (
                  <td key={q}>
                    {cards
                      .filter(c => c.q === q && c.lanes[0] === l.id)
                      .map(c => (
                        <div key={c.id} className={qIdx(c.q) < qIdx(qNow()) ? 'lateq' : ''}>
                          <Chip c={c} />
                        </div>
                      ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
/** one row per concept on a real time axis: discovery, design-ready and development bars, today marked */
export function TimelineView() {
  const a = useApi();
  const cards = [...a.data.cards.values()].filter(c => c.kind !== 'moment' && isQ(c.q));
  if (!cards.length) return <p className="empty">No items.</p>;
  const all = cards.map(c => c.q).sort((x, y) => qIdx(x) - qIdx(y));
  const qs = qRange(qIdx(all[0]) < qIdx(qNow()) ? all[0] : qNow(), qAdd(all[all.length - 1], 1));
  const n = qs.length;
  const d = new Date();
  const nowPos = ((qIdx(qNow()) - qIdx(qs[0]) + ((d.getMonth() % 3) + d.getDate() / 31) / 3) / n) * 100;
  const span = (cs: Card[]) => {
    if (!cs.length) return null;
    const i = cs.map(c => qIdx(c.q));
    const s = Math.min(...i) - qIdx(qs[0]),
      e = Math.max(...i) - qIdx(qs[0]) + 1;
    return { left: `${(s / n) * 100}%`, width: `${((e - s) / n) * 100}%` };
  };
  const cons = [...a.data.concepts.values()].sort((x, y) => x.priority - y.priority);
  return (
    <div className="tl">
      <div className="tlh" style={{ ['--n' as string]: n }}>
        <span />
        {qs.map(q => (
          <span key={q}>{qLabel(q)}</span>
        ))}
      </div>
      {cons.map(k => {
        const cs = cards.filter(c => c.concepts.includes(k.id));
        const disc = span(cs.filter(c => ['backlog', 'pre', 'discovery'].includes(c.status))),
          ready = span(cs.filter(c => c.status === 'ready')),
          dev = span(cs.filter(c => ['dev', 'done', 'blocked'].includes(c.status)));
        return (
          <div key={k.id} className="tlr">
            <a href={conceptLink(k.id)}>{k.title}</a>
            <div className="tlt" style={{ ['--n' as string]: n }}>
              {disc && (
                <span className="b disc" style={disc}>
                  Discovery
                </span>
              )}
              {ready && (
                <span className="b ready" style={ready}>
                  Design ready
                </span>
              )}
              {dev && (
                <span className="b dev" style={dev}>
                  Development
                </span>
              )}
              <i className="today" style={{ left: `${nowPos}%` }} aria-label="today" />
            </div>
          </div>
        );
      })}
      <p className="hint">Bars span the quarters of the concept’s items in each state. The line marks today.</p>
    </div>
  );
}
