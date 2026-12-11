import {
  DECISION_STATUS,
  decisionDue,
  decisionItems,
  decisionLate,
  decisionPriority,
  qAdd,
  qLabel,
  qNow,
  type Decision,
} from '@vantage/shared';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { aiReady } from '../../aiui';
import { toast, write } from '../../ui';
import { Text, useBuffer } from '../../components/kit';
import { openCard } from '../CardDrawer';
import { Prep, delayScenario, proposeUpdates, recordDecision } from './Prep';
import { openDecision, useOpen } from './open';

/* ---------- the decision record ---------- */
export function DecisionPanel() {
  const id = useOpen();
  const a = useApi();
  const d = id ? a.data.decisions.get(id) : undefined;
  if (!id) return null;
  if (!d)
    return (
      <aside className="drawer">
        <button type="button" className="x" onClick={() => openDecision(null)} aria-label="Close">
          ✕
        </button>
        <p>This decision was deleted.</p>
      </aside>
    );
  return <DecisionForm key={d.id} d={d} />;
}

/** state and actions of DecisionForm */
function useDecisionFormState({ d }: { d: Decision }) {
  const a = useApi();
  const ro = !a.canWrite;
  const [v, setV, changed, reset] = useBuffer<Decision>(d, `dec-${d.id}`);
  const set = (p: Partial<Decision>) => setV({ ...v, ...p });
  const due = decisionDue(d, a.data.cards),
    pr = decisionPriority(d, a.data.cards),
    items = decisionItems(d, a.data.cards);
  const goals = a.data.strategy.get('main')?.goals || [];
  const save = async () => {
    const fields: Partial<Decision> = {};
    (Object.keys(v) as (keyof Decision)[]).forEach(k => {
      if (JSON.stringify(v[k]) !== JSON.stringify(d[k]) && !['rev', 'updatedAt', 'updatedBy'].includes(k))
        (fields as Record<string, unknown>)[k] = v[k];
    });
    if (await write(f => api.patch<Decision>('decisions', d.id, fields, undefined, f))) toast('Saved.');
  };
  const close = () => {
    if (changed && !confirm('Discard your changes?')) return;
    openDecision(null);
  };
  const del = async () => {
    if (!confirm(`Delete “${d.title}”? It goes to the trash.`)) return;
    if (
      await write(async () => {
        await api.remove('decisions', d.id);
        return true;
      })
    )
      openDecision(null);
  };
  const quarters = Array.from({ length: 12 }, (_, i) => qAdd(qNow(), i - 2));
  return { d, a, ro, v, changed, reset, set, due, pr, items, goals, save, close, del, quarters };
}

type DecisionFormState = ReturnType<typeof useDecisionFormState>;

function DecisionForm({ d }: { d: Decision }) {
  const s = useDecisionFormState({ d });
  const { a, ro, v, changed, reset, set, due, pr, save, close, del } = s;
  return (
    <aside className="drawer wide" aria-label={`Decision: ${d.title}`}>
      <div className="dhead">
        <span className="kick">Decision</span>
        <button type="button" className="x" onClick={close} aria-label="Close">
          ✕
        </button>
      </div>
      <Text label="Title" value={v.title} ro={ro} onChange={t => set({ title: t })} />
      <Text
        area
        label="Subject — what has to be decided"
        value={v.subject}
        ro={ro}
        onChange={t => set({ subject: t })}
      />
      <DecisionPeople s={s} />
      <p className="note">
        <b>Needed by {due.q ? qLabel(due.q) : '—'}</b> — {due.why}. Priority <b>{pr.level}</b>: {pr.why.join('; ')}.
        {decisionLate(d, a.data.cards) ? ' Late: it holds up delivery.' : ''}
      </p>
      <Text area label="Proposal" value={v.proposal} ro={ro} onChange={t => set({ proposal: t })} />
      <Text area label="Rationale" value={v.rationale} ro={ro} onChange={t => set({ rationale: t })} />
      <DecisionImpact s={s} />
      <DecisionLinks s={s} />
      {!ro && (
        <div className="acts sticky">
          <button type="button" className="btn danger" onClick={del}>
            Delete
          </button>
          <span className="sp" />
          <button type="button" className="btn ghost" disabled={!changed} onClick={reset}>
            Undo changes
          </button>
          <button type="button" className="btn pri" disabled={!changed} onClick={save}>
            Save
          </button>
        </div>
      )}
      <DecisionRecord s={s} />
    </aside>
  );
}

/** who decides and prepares, when it is wanted and when it is due */
function DecisionPeople({ s }: { s: DecisionFormState }) {
  const { ro, v, set, quarters } = s;
  return (
    <>
      <div className="grid2">
        <label className="field">
          Status
          <select value={v.status} disabled={ro} onChange={e => set({ status: e.target.value as Decision['status'] })}>
            {DECISION_STATUS.map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Legal readiness
          <select value={v.legal} disabled={ro} onChange={e => set({ legal: e.target.value as Decision['legal'] })}>
            <option value="">not rated</option>
            <option value="red">red</option>
            <option value="yellow">yellow</option>
            <option value="green">green</option>
          </select>
        </label>
        <Text label="Decision maker" value={v.maker} ro={ro} onChange={t => set({ maker: t })} />
        <Text label="Prepared by" value={v.preparer} ro={ro} onChange={t => set({ preparer: t })} />
        <label className="field">
          Wanted by
          <select value={v.want} disabled={ro} onChange={e => set({ want: e.target.value })}>
            <option value="">—</option>
            {quarters.map(q => (
              <option key={q} value={q}>
                {qLabel(q)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Latest acceptable <span className="hint">overrides the rule</span>
          <select value={v.last || ''} disabled={ro} onChange={e => set({ last: e.target.value || undefined })}>
            <option value="">— follow the roadmap —</option>
            {quarters.map(q => (
              <option key={q} value={q}>
                {qLabel(q)}
              </option>
            ))}
          </select>
        </label>
      </div>
    </>
  );
}

/** consequence, mitigation and goals */
function DecisionImpact({ s }: { s: DecisionFormState }) {
  const { a, ro, v, set } = s;
  return (
    <>
      <div className="grid2">
        <Text
          area
          label="Consequence if not decided"
          value={v.consequence}
          ro={ro}
          onChange={t => set({ consequence: t })}
        />
        <Text area label="Mitigation" value={v.mitigation} ro={ro} onChange={t => set({ mitigation: t })} />
      </div>
      <fieldset className="field">
        <legend>Concepts</legend>
        <div className="checks">
          {[...a.data.concepts.values()].map(k => (
            <label key={k.id}>
              <input
                type="checkbox"
                disabled={ro}
                checked={v.concepts.includes(k.id)}
                onChange={e =>
                  set({ concepts: e.target.checked ? [...v.concepts, k.id] : v.concepts.filter(x => x !== k.id) })
                }
              />{' '}
              {k.title}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** linked concepts and roadmap items */
function DecisionLinks({ s }: { s: DecisionFormState }) {
  const { a, ro, v, set, goals } = s;
  return (
    <>
      <label className="field">
        Roadmap items
        <select disabled={ro} value="" onChange={e => e.target.value && set({ cards: [...v.cards, e.target.value] })}>
          <option value="">+ Link an item…</option>
          {[...a.data.cards.values()]
            .filter(c => c.kind !== 'moment' && !v.cards.includes(c.id))
            .map(c => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
        </select>
      </label>
      <ul className="deps">
        {v.cards
          .map(id => a.data.cards.get(id))
          .filter(Boolean)
          .map(c => (
            <li key={c!.id}>
              <button type="button" className="linkish" onClick={() => openCard(c!.id)}>
                {c!.title}
              </button>{' '}
              <span className="hint">{qLabel(c!.q)}</span>
              {!ro && (
                <button
                  type="button"
                  className="ib"
                  aria-label="Unlink"
                  onClick={() => set({ cards: v.cards.filter(x => x !== c!.id) })}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
      </ul>
      <fieldset className="field">
        <legend>Strategic goals</legend>
        <div className="checks">
          {goals.map(g => (
            <label key={g.id}>
              <input
                type="checkbox"
                disabled={ro}
                checked={v.goals.includes(g.id)}
                onChange={e => set({ goals: e.target.checked ? [...v.goals, g.id] : v.goals.filter(x => x !== g.id) })}
              />{' '}
              {g.id} {g.title}
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}

/** preparation, decision and history sections */
function DecisionRecord({ s }: { s: DecisionFormState }) {
  const { d, ro, items } = s;
  return (
    <>
      <section className="dsec">
        <h3>Decision preparation</h3>
        <Prep d={d} ro={ro} />
      </section>
      <section className="dsec">
        <h3>Record the decision</h3>
        {d.decided ? (
          <p>
            <b>Decided</b> {new Date(d.decided.at).toLocaleDateString('en-GB')} by {d.decided.by}: {d.decided.text}
            {d.decided.option ? ` (option: ${d.decided.option})` : ''}
          </p>
        ) : (
          <p className="hint">Not decided yet.</p>
        )}
        {!ro && (
          <button type="button" className="btn sm" onClick={() => recordDecision(d)}>
            Record decision…
          </button>
        )}
        {d.decided && aiReady() && (
          <button type="button" className="btn sm ai" onClick={() => proposeUpdates(d.id)}>
            ✦ Propose roadmap updates
          </button>
        )}
      </section>
      <section className="dsec">
        <h3>If the decision is late</h3>
        <p className="hint">
          What slips if the decision comes later. A scenario becomes a proposal that an admin approves.
        </p>
        {!ro && items.length > 0 && (
          <button type="button" className="btn sm" onClick={() => delayScenario(d)}>
            Delay scenario…
          </button>
        )}
        {!items.length && <p className="hint">No linked item.</p>}
      </section>
    </>
  );
}
