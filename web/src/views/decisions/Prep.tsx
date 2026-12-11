import { useState } from 'react';
import { decisionItems, qAdd, qLabel, type Decision, type Proposal } from '@vantage/shared';
import { api } from '../../api';
import { aiFeedback, aiReady, runAi } from '../../aiui';
import { openModal, toast, write } from '../../ui';
import { Text, useBuffer } from '../../components/kit';

/** state and actions of Prep */
function usePrepState({ d, ro }: { d: Decision; ro: boolean }) {
  const init = d.prep || { context: '', situation: '', options: [] };
  const [p, setP, changed] = useBuffer(init, `prep-${d.id}`);
  return { d, ro, init, p, setP, changed };
}

type PrepState = ReturnType<typeof usePrepState>;

export function Prep({ d, ro }: { d: Decision; ro: boolean }) {
  const state = usePrepState({ d, ro });
  const { p, setP } = state;
  return (
    <>
      <Text area label="Context" value={p.context} ro={ro} onChange={t => setP({ ...p, context: t })} />
      <Text area label="Decision situation" value={p.situation} ro={ro} onChange={t => setP({ ...p, situation: t })} />
      {p.options.map((o, i) => (
        <PrepOption state={state} key={i} o={o} i={i} />
      ))}
      <PrepActions state={state} />
    </>
  );
}

export async function recordDecision(d: Decision) {
  const r = await openModal<{ text: string; option: string }>(close => (
    <form
      onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        close({ text: String(f.get('t')).trim(), option: String(f.get('o') || '') });
      }}
    >
      <h3>Record decision</h3>
      <label className="field">
        What was decided, by whom, on what condition
        <textarea name="t" rows={4} required autoFocus />
      </label>
      {(d.prep?.options || []).length > 0 && (
        <label className="field">
          Chosen option
          <select name="o">
            <option value="">—</option>
            {d.prep!.options.map((o, i) => (
              <option key={i} value={o.text}>
                {o.text}
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="hint">
        The status becomes Accepted.
        {aiReady()
          ? ' Then the AI proposes the roadmap updates that follow; an admin approves them under Proposals.'
          : ' Move the affected items with a reason, or ask an admin to propose the updates with AI.'}
      </p>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button className="btn pri">Record</button>
      </div>
    </form>
  ));
  if (!r) return;
  if (
    !(await write(f =>
      api.patch<Decision>(
        'decisions',
        d.id,
        { status: 'Accepted', decided: { ...r, at: new Date().toISOString(), by: api.name } },
        `Decision recorded: ${r.text}`,
        f,
      ),
    ))
  )
    return;
  toast('Decision recorded.');
  if (aiReady()) await proposeUpdates(d.id, r.text);
}

export async function proposeUpdates(id: string, text?: string) {
  const res = await runAi<{ summary?: string; proposal: Proposal | null; note?: string }>('decision_update', {
    decisionId: id,
    ...(text ? { text } : {}),
  });
  if (!res) return;
  if (!res.proposal) {
    toast(res.note || 'The decision does not need a roadmap update.');
    return;
  }
  toast(`Proposal created with ${res.proposal.items.length} change(s). Review it under Proposals.`);
  location.hash = '#/proposals';
}

export async function delayScenario(d: Decision) {
  const items = decisionItems(d, api.data.cards);
  const r = await openModal<{ n: number; pick: string[] }>(close => <DelayForm d={d} onDone={close} />, true);
  if (!r) return;
  const p = await write(() =>
    api.create<Proposal>('proposals', {
      title: `Decision “${d.title}” is ${r.n} quarter(s) late`,
      summary: `Items that depend on the decision move ${r.n} quarter(s) later.`,
      source: `decision:${d.id}`,
      status: 'pending',
      items: items
        .filter(c => r.pick.includes(c.id))
        .map(c => ({
          op: 'move',
          cardId: c.id,
          from: c.q,
          to: qAdd(c.q, r.n),
          reason: `waits for the decision “${d.title}”`,
          sel: true,
        })),
    }),
  );
  if (p) toast('Proposal created. An admin approves it under Proposals.');
}

function DelayForm({ d, onDone }: { d: Decision; onDone: (v?: { n: number; pick: string[] }) => void }) {
  const items = decisionItems(d, api.data.cards);
  const [n, setN] = useState(1);
  const [pick, setPick] = useState(items.map(c => c.id));
  return (
    <div>
      <h3>Delay scenario</h3>
      <label className="field">
        The decision comes
        <select value={n} onChange={e => setN(+e.target.value)}>
          {[1, 2, 3, 4].map(x => (
            <option key={x} value={x}>
              {x} quarter(s) late
            </option>
          ))}
        </select>
      </label>
      <ul className="impact">
        {items.map(c => (
          <li key={c.id}>
            <label>
              <input
                type="checkbox"
                checked={pick.includes(c.id)}
                onChange={e => setPick(e.target.checked ? [...pick, c.id] : pick.filter(x => x !== c.id))}
              />{' '}
              {c.title}: {qLabel(c.q)} → {qLabel(qAdd(c.q, n))}
            </label>
          </li>
        ))}
      </ul>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancel
        </button>
        <button type="button" className="btn pri" disabled={!pick.length} onClick={() => onDone({ n, pick })}>
          Create proposal
        </button>
      </div>
    </div>
  );
}

/** one option with its pros and cons */
function PrepOption({ state, o, i }: { state: PrepState; o: { text: string; pro: string; con: string }; i: number }) {
  const { ro, p, setP } = state;
  return (
    <div key={i} className="opt">
      <Text
        label={`Option ${i + 1}`}
        value={o.text}
        ro={ro}
        onChange={t => setP({ ...p, options: p.options.map((x, j) => (j === i ? { ...x, text: t } : x)) })}
      />
      <div className="grid2">
        <Text
          area
          label="For"
          value={o.pro}
          ro={ro}
          onChange={t => setP({ ...p, options: p.options.map((x, j) => (j === i ? { ...x, pro: t } : x)) })}
        />
        <Text
          area
          label="Against"
          value={o.con}
          ro={ro}
          onChange={t => setP({ ...p, options: p.options.map((x, j) => (j === i ? { ...x, con: t } : x)) })}
        />
      </div>
      {!ro && (
        <button
          type="button"
          className="linkish"
          onClick={() => setP({ ...p, options: p.options.filter((_, j) => j !== i) })}
        >
          Remove option
        </button>
      )}
    </div>
  );
}

/** add an option, AI preparation, save */
function PrepActions({ state }: { state: PrepState }) {
  const { d, ro, init, p, setP, changed } = state;
  return (
    <>
      {!ro && (
        <div className="vrow">
          <button
            type="button"
            className="btn sm ghost"
            onClick={() => setP({ ...p, options: [...p.options, { text: '', pro: '', con: '' }] })}
          >
            + Option
          </button>
          {aiReady() && (
            <button
              type="button"
              className="btn sm ai"
              onClick={async () => {
                const r = await runAi<typeof init>('decision_prep', { decisionId: d.id });
                if (r) {
                  setP({
                    context: r.context || '',
                    situation: r.situation || '',
                    options: (r.options || []).map(o => ({ text: o.text || '', pro: o.pro || '', con: o.con || '' })),
                  });
                  toast('Draft filled in. Review it, then save — or press Discard draft.');
                }
              }}
            >
              ✦ Prepare
            </button>
          )}
          {changed && aiReady() && (
            <button
              type="button"
              className="btn sm ghost"
              onClick={() => {
                setP(init);
                aiFeedback('decision_prep', d.title);
              }}
            >
              Discard draft
            </button>
          )}
          <span className="sp" />
          <button
            type="button"
            className="btn sm pri"
            disabled={!changed}
            onClick={async () => {
              if (
                await write(f => api.patch<Decision>('decisions', d.id, { prep: p }, 'Decision preparation edited', f))
              )
                toast('Saved.');
            }}
          >
            Save preparation
          </button>
        </div>
      )}
    </>
  );
}
