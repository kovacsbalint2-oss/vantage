import { useState } from 'react';
import {
  decisionBlocks,
  decisionDue,
  decisionLate,
  decisionOpen,
  decisionPriority,
  qAdd,
  qIdx,
  qLabel,
  qNow,
  type Decision,
} from '@vantage/shared';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { write } from '../../ui';
import { conceptLink } from '../Concepts';
import { DecisionsViewState } from '../Decisions';
import { ctitle, openDecision } from './open';

const colOf = (q: string | null, now: string) =>
  !q ? 'none' : qIdx(q) < qIdx(now) ? 'over' : qIdx(q) > qIdx(qAdd(now, 6)) ? 'later' : q;

/** state and actions of DecRoad */
function useDecRoadState() {
  const a = useApi();
  const now = qNow();
  const [f, setF] = useState<{ con: string | null; col: string | null; due: string }>({
    con: null,
    col: null,
    due: '',
  });
  const all = [...a.data.decisions.values()].map(d => ({
    d,
    due: decisionDue(d, a.data.cards),
    p: decisionPriority(d, a.data.cards),
    late: decisionLate(d, a.data.cards),
  }));
  const open = all.filter(x => decisionOpen(x.d));
  const cols = ['over', ...[0, 1, 2, 3, 4, 5, 6].map(i => qAdd(now, i)), 'later', 'none'];
  const colL = (c: string) =>
    c === 'over' ? 'Overdue' : c === 'later' ? 'Later' : c === 'none' ? 'Unscheduled' : qLabel(c);
  const rows = [...new Set(open.map(x => x.d.concepts[0] || ''))].sort((x, y) => ctitle(x).localeCompare(ctitle(y)));
  const keep = (x: (typeof open)[number]) =>
    (f.con == null || (x.d.concepts[0] || '') === f.con) &&
    (!f.col || colOf(x.due.q, now) === f.col) &&
    (!f.due || (f.due === 'now' ? !!x.due.q && qIdx(x.due.q) <= qIdx(now) : f.due === 'none' ? !x.due.q : true));
  const list = open
    .filter(keep)
    .sort((x, y) => (x.due.q ? qIdx(x.due.q) : 999) - (y.due.q ? qIdx(y.due.q) : 999) || y.p.score - x.p.score);
  const kpi: [string, string, number][] = [
    ['', 'Open', open.length],
    ['closed', 'Closed', all.length - open.length],
    ['now', 'Due now', open.filter(x => x.due.q && qIdx(x.due.q) <= qIdx(now)).length],
    ['none', 'Unscheduled', open.filter(x => !x.due.q).length],
  ];
  return { a, now, f, setF, open, cols, colL, rows, list, kpi };
}

type DecRoadState = ReturnType<typeof useDecRoadState>;

export function DecRoad() {
  const state = useDecRoadState();
  const { f, setF, kpi } = state;
  return (
    <>
      <div className="stats">
        {kpi.map(([k, l, n]) => (
          <button
            key={l}
            type="button"
            className={f.due === k && k !== 'closed' ? 'on' : ''}
            disabled={k === 'closed'}
            onClick={() => setF({ ...f, due: f.due === k ? '' : k })}
          >
            <b>{n}</b> {l}
          </button>
        ))}
      </div>
      <p className="hint">
        A decision is needed by the end of the quarter before delivery starts — the earliest unfinished roadmap item
        linked to it or its concept. A fixed latest date overrides this. When the roadmap moves, the deadlines move with
        it.
      </p>
      <DecHeatmap state={state} />
      <DecList state={state} />
    </>
  );
}

/** decisions per quarter as a heatmap */
function DecHeatmap({ state }: { state: DecRoadState }) {
  const { now, f, setF, open, cols, colL, rows } = state;
  return (
    <div className="tw">
      <table className="heat">
        <caption className="hint">Open decisions per concept and deadline quarter. Click a cell to filter.</caption>
        <thead>
          <tr>
            <th scope="col">Concept</th>
            {cols.map(c => (
              <th key={c} scope="col" className={c === now ? 'now' : c === 'over' ? 'over' : ''}>
                {colL(c)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(k => (
            <tr key={k}>
              <th scope="row">
                {k ? <a href={conceptLink(k)}>{ctitle(k)}</a> : <span className="hint">Programme</span>}
              </th>
              {cols.map(c => {
                const n = open.filter(x => (x.d.concepts[0] || '') === k && colOf(x.due.q, now) === c).length;
                const on = f.con === k && f.col === c;
                return (
                  <td key={c}>
                    {n ? (
                      <button
                        type="button"
                        className={`hc${c === 'over' ? ' over' : ''}${on ? ' on' : ''}`}
                        style={{ ['--n' as string]: Math.min(n, 4) }}
                        aria-label={`${n} decision(s)`}
                        onClick={() => setF({ ...f, con: on ? null : k, col: on ? null : c })}
                      >
                        {n}
                      </button>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** decisions in order of due date */
function DecList({ state }: { state: DecRoadState }) {
  const { a, now, list } = state;
  return (
    <div className="dlist">
      {list.map(x => {
        const b = decisionBlocks(x.d, a.data.cards);
        return (
          <article
            key={x.d.id}
            className={`dc${x.late ? ' late' : ''}`}
            onClick={() => openDecision(x.d.id)}
            onKeyDown={e => {
              if (e.key === 'Enter') openDecision(x.d.id);
            }}
            tabIndex={0}
          >
            <div className="dq">
              <b className={x.due.q && qIdx(x.due.q) < qIdx(now) ? 'over' : ''}>{x.due.q ? qLabel(x.due.q) : '—'}</b>
              <span>{x.due.fixed ? 'fixed' : x.due.q ? 'from the roadmap' : 'unscheduled'}</span>
            </div>
            <div>
              <h4>{x.d.title}</h4>
              <p className="hint">
                {x.d.maker || 'decision maker not set'} · {x.d.status}
                {x.d.concepts.length ? ` · ${x.d.concepts.map(ctitle).join(', ')}` : ''}
              </p>
              {x.late && <p className="warnline">Late: it holds up delivery</p>}
              {b && (
                <p className="hint">
                  Blocks {b.title} ({qLabel(b.q)})
                </p>
              )}
            </div>
            <span className={`prio p-${x.p.level.toLowerCase()}`} title={x.p.why.join('; ')}>
              {x.p.level}
            </span>
          </article>
        );
      })}
      {!list.length && <p className="empty">Nothing to show.</p>}
    </div>
  );
}

/** decisions that can be closed */
export function CleanupNotice({ state }: { state: DecisionsViewState }) {
  const { a, clean } = state;
  return (
    <>
      {clean.length > 0 && (
        <div className="note">
          <b>Suggested status changes ({clean.length})</b>
          <p className="hint">From the data, without AI. Nothing changes until you approve.</p>
          <ul>
            {clean.map(c => {
              const d = a.data.decisions.get(c.id)!;
              return (
                <li key={c.id}>
                  <b>{d.title}</b>: {d.status} → {c.to} <span className="hint">— {c.why}</span>{' '}
                  {a.canWrite && (
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() =>
                        write(f => api.patch<Decision>('decisions', c.id, { status: c.to }, `Clean-up: ${c.why}`, f))
                      }
                    >
                      Approve
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
