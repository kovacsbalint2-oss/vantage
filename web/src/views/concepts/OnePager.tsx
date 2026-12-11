import { type ReactNode } from 'react';
import { decisionBlocks, decisionDue, decisionOpen, deliverablePeriod, qLabel, type Concept } from '@vantage/shared';
import { useApi } from '../../useApi';
import { openCard } from '../CardDrawer';
import { openDecision } from '../Decisions';
import { DepsViewState } from './Deps';
import { LEGAL, P, Txt, cardsOf } from './shared';

/** state and actions of OnePager */
function useOnePagerState({ k }: { k: Concept }) {
  const a = useApi();
  const cs = cardsOf(k.id);
  const decs = [...a.data.decisions.values()].filter(d => d.concepts.includes(k.id) && decisionOpen(d));
  const boxes: [string, ReactNode][] = [
    ['What it gives', <p>{k.summary.value || k.summary.goal || '[to clarify]'}</p>],
    [
      'How it works',
      k.flow.length ? (
        <ol>
          {k.flow.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ol>
      ) : (
        <p>[to clarify]</p>
      ),
    ],
    [
      'What it is made of',
      k.elements.length ? (
        <ul>
          {k.elements.map(e => (
            <li key={e.id}>{e.name}</li>
          ))}
        </ul>
      ) : (
        <p>[to clarify]</p>
      ),
    ],
    [
      'What and who it needs',
      <ul>
        {k.external.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
        {decs.map(d => (
          <li key={d.id}>Decision: {d.title}</li>
        ))}
        {!k.external.length && !decs.length && <li>Nothing recorded</li>}
      </ul>,
    ],
    [
      'Delivery',
      k.deliverables.length ? (
        <ul>
          {k.deliverables.map(d => {
            const p = deliverablePeriod(a.data.cards.values(), d.id, d.plannedQ);
            return (
              <li key={d.id}>
                <b>{d.name}</b> {p.from ? `(${qLabel(p.from)}${p.to !== p.from ? ` – ${qLabel(p.to!)}` : ''})` : ''}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>[to clarify]</p>
      ),
    ],
    [
      'Validation',
      k.kpis.length ? (
        <ul>
          {k.kpis.map((x, i) => (
            <li key={i}>
              {x.name}: {x.target || '[to clarify]'}
            </li>
          ))}
        </ul>
      ) : (
        <p>[to clarify]</p>
      ),
    ],
  ];
  return { k, a, cs, decs, boxes };
}

type OnePagerState = ReturnType<typeof useOnePagerState>;

export function OnePager({ k }: { k: Concept }) {
  const state = useOnePagerState({ k });
  return (
    <>
      <div className="vrow">
        <span className="hint">Built from the concept’s own data — edit the other tabs to change it.</span>
        <span className="sp" />
        <button
          type="button"
          className="btn sm"
          onClick={() => {
            document.body.classList.add('print-op');
            window.print();
            setTimeout(() => document.body.classList.remove('print-op'), 500);
          }}
        >
          Print / PDF
        </button>
      </div>
      <OnePagerArticle state={state} />
    </>
  );
}

/** the printable one-page article */
function OnePagerArticle({ state }: { state: OnePagerState }) {
  const { k, cs, boxes } = state;
  return (
    <article className="onepager">
      <header>
        <span className="kick">
          {k.status} · {cs.length} roadmap items
        </span>
        <h2>{k.title}</h2>
        <p>{k.summary.pill}</p>
      </header>
      <div className="opstats">
        {k.kpis.slice(0, 4).map((x, i) => (
          <div key={i}>
            <b>{x.target || '—'}</b>
            <span>{x.name}</span>
          </div>
        ))}
      </div>
      <div className="opboxes">
        {boxes.map(([h, b], i) => (
          <section key={h}>
            <h3>
              <span>{i + 1}</span>
              {h}
            </h3>
            {b}
          </section>
        ))}
      </div>
    </article>
  );
}

/** decisions linked to the concept */
export function DecisionPoints({ state }: { state: DepsViewState }) {
  const { a, decs, add } = state;
  return (
    <P t="Decision points">
      <p className="hint">The same records as in the Decisions view; a change in either place shows in both.</p>
      <table className="tbl">
        <thead>
          <tr>
            <th>Decision</th>
            <th>Decision maker</th>
            <th>Needed by</th>
            <th>Status</th>
            <th>What it blocks</th>
          </tr>
        </thead>
        <tbody>
          {decs.map(d => {
            const due = decisionDue(d, a.data.cards);
            const b = decisionOpen(d) ? decisionBlocks(d, a.data.cards) : undefined;
            return (
              <tr key={d.id}>
                <td>
                  <button type="button" className="linkish" onClick={() => openDecision(d.id)}>
                    {d.title}
                  </button>
                </td>
                <td>{d.maker || '—'}</td>
                <td>{due.q ? qLabel(due.q) : 'unscheduled'}</td>
                <td>{d.status}</td>
                <td>
                  {b ? (
                    <button type="button" className="linkish" onClick={() => openCard(b.id)}>
                      {b.title}
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            );
          })}
          {!decs.length && (
            <tr>
              <td colSpan={5} className="hint">
                No decision linked.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      {a.canWrite && (
        <button type="button" className="btn sm" onClick={add}>
          + Decision point
        </button>
      )}
    </P>
  );
}

/** open questions, external dependencies and legal context */
export function DepsDetails({ state }: { state: DepsViewState }) {
  const { k, a, toggleQ } = state;
  return (
    <>
      <P t="Open questions">
        {k.questions.length ? (
          <ul className="qs">
            {k.questions.map((q, i) => (
              <li key={q.id} className={q.state}>
                <button
                  type="button"
                  className={`qst${q.state === 'answered' ? ' on' : ''}`}
                  disabled={!a.canWrite}
                  onClick={() => toggleQ(i)}
                >
                  {q.state === 'answered' ? 'Answered' : 'Open'}
                </button>{' '}
                <b>{q.q}</b>
                {q.impact && <div className="hint">Impact: {q.impact}</div>}
                {q.decision && <div>Decision: {q.decision}</div>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="missing">No question recorded.</p>
        )}
      </P>
      <P t="External dependencies">
        {k.external.length ? (
          <ul>
            {k.external.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        ) : (
          <p className="missing">None recorded.</p>
        )}
      </P>
      <P t="Legal context">
        <p>
          <span className={`legal l-${k.legal.state || 'none'}`}>{LEGAL[k.legal.state]}</span>
        </p>
        <Txt v={k.legal.notes} />
      </P>
    </>
  );
}
