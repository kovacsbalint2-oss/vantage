import { useState } from 'react';
import {
  decisionDue,
  decisionOpen,
  qIdx,
  qLabel,
  qNow,
  type Concept,
  type Decision,
  type Question,
} from '@vantage/shared';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { write } from '../../ui';
import { conceptLink } from '../Concepts';
import { Cell } from './Table';
import { openDecision } from './open';

/** state and actions of Questions */
function useQuestionsState() {
  const a = useApi();
  const cons = [...a.data.concepts.values()].sort((x, y) => x.priority - y.priority);
  const [closed, setClosed] = useState<Record<string, boolean>>({ Accepted: true });
  const groups = ['Drafted', 'Prepared', 'Reviewed', 'Accepted']
    .map(s => [s, cons.filter(c => c.status === s)] as const)
    .filter(g => g[1].length);
  const save = (k: string, i: number, p: Record<string, string>) => {
    const c = a.data.concepts.get(k)!;
    return write(f =>
      api.patch<Concept>(
        'concepts',
        k,
        { questions: c.questions.map((q, j) => (j === i ? { ...q, ...p } : q)) },
        'Question edited',
        f,
      ),
    );
  };
  return { a, closed, setClosed, groups, save };
}

type QuestionsState = ReturnType<typeof useQuestionsState>;

export function Questions() {
  const state = useQuestionsState();
  const { groups } = state;
  return (
    <>
      {groups.map(([s, cs]) => (
        <QuestionGroup state={state} key={s} s={s} cs={cs} />
      ))}
    </>
  );
}

/** open questions of the concepts with one status */
function QuestionGroup({ state, s, cs }: { state: QuestionsState; s: string; cs: Concept[] }) {
  const { a, closed, setClosed } = state;
  return (
    <section key={s} className="qg">
      <h3>
        <button
          type="button"
          className="linkish"
          aria-expanded={!closed[s]}
          onClick={() => setClosed({ ...closed, [s]: !closed[s] })}
        >
          {closed[s] ? '▸' : '▾'} {s}
        </button>{' '}
        <span className="hint">{cs.length}</span>
      </h3>
      {!closed[s] && (
        <table className="tbl">
          <thead>
            <tr>
              <th>Topic</th>
              <th>The question</th>
              <th>Impact</th>
              <th>Decision</th>
              <th>Decisions in the register</th>
            </tr>
          </thead>
          <tbody>
            {cs.flatMap(c => {
              const decs = [...a.data.decisions.values()].filter(d => d.concepts.includes(c.id));
              const n = [...a.data.cards.values()].filter(x => x.concepts.includes(c.id)).length;
              const qs = c.questions.length ? c.questions : [null];
              return qs.map((q, i) => (
                <QuestionRow key={`${c.id}-${i}`} state={state} c={c} q={q} i={i} rows={qs.length} decs={decs} n={n} />
              ));
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** one question of a concept; the first row also names the concept and its decisions */
function QuestionRow({
  state,
  c,
  q,
  i,
  rows,
  decs,
  n,
}: {
  state: QuestionsState;
  c: Concept;
  q: Question | null;
  i: number;
  rows: number;
  decs: Decision[];
  n: number;
}) {
  const { a, save } = state;
  return (
    <tr>
      {i === 0 && (
        <th rowSpan={rows} scope="row">
          <a href={conceptLink(c.id)}>{c.title}</a>
          <div className="hint">
            {n} item(s) build on it · {decs.filter(decisionOpen).length} open decision(s)
          </div>
        </th>
      )}
      {q ? (
        <>
          <td>
            <Cell v={q.q} ro={!a.canWrite} onSave={t => save(c.id, i, { q: t })} />
          </td>
          <td>
            <Cell v={q.impact} ro={!a.canWrite} onSave={t => save(c.id, i, { impact: t })} />
          </td>
          <td>
            <Cell
              v={q.decision}
              ro={!a.canWrite}
              onSave={t => save(c.id, i, { decision: t, state: t ? 'answered' : 'open' })}
            />
          </td>
        </>
      ) : (
        <td colSpan={3} className="hint">
          No question recorded.
        </td>
      )}
      {i === 0 && (
        <td rowSpan={rows}>
          {decs.map(d => {
            const due = decisionDue(d, a.data.cards);
            return (
              <div key={d.id}>
                <button type="button" className="linkish" onClick={() => openDecision(d.id)}>
                  {d.title}
                </button>{' '}
                <span className="hint">
                  {decisionOpen(d)
                    ? due.q && qIdx(due.q) <= qIdx(qNow())
                      ? '🔥 due now'
                      : due.q
                        ? qLabel(due.q)
                        : 'unscheduled'
                    : '✓ closed'}
                </span>
              </div>
            );
          })}
        </td>
      )}
    </tr>
  );
}
