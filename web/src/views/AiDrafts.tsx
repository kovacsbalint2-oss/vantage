import { useState } from 'react';
import { isQ, qAdd, qLabel, qNow, type Card, type Concept, type Goal } from '@vantage/shared';
import { api } from '../api';
import { aiFeedback, aiReady, runAi } from '../aiui';
import { openModal, toast, write } from '../ui';
import { rid } from '../components/kit';
import { blankConcept, conceptLink } from './Concepts';

/** AI drafts that create records: a concept from a pasted text, capabilities from a strategic goal. */
type FromText = {
  title: string;
  summary: Concept['summary'];
  elements: { name: string; desc: string }[];
  flow: string[];
  kpis: Concept['kpis'];
  external: string[];
  questions: string[];
};
export function ConceptFromText({ next }: { next: number }) {
  if (!aiReady()) return null;
  const go = async () => {
    const text = await askSourceText();
    if (!text) return;
    const r = await runAi<FromText>('concept_from_text', { text });
    if (!r) return;
    if (!(await reviewDraft(r))) {
      aiFeedback('concept_from_text', text.slice(0, 300));
      return;
    }
    const c = await createFromDraft(r, next);
    if (c) location.hash = conceptLink(c.id);
  };
  return (
    <button type="button" className="btn sm ai" onClick={go}>
      ✦ From a text
    </button>
  );
}

function askSourceText() {
  return openModal<string>(
    close => (
      <form
        onSubmit={e => {
          e.preventDefault();
          close(String(new FormData(e.currentTarget).get('t') || ''));
        }}
      >
        <h3>✦ New concept from a text</h3>
        <p className="hint">
          Paste a one-pager, workshop notes or a brief. The AI fills only what the text says; you review before anything
          is created.
        </p>
        <label className="field">
          Text
          <textarea name="t" rows={12} required autoFocus />
        </label>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => close()}>
            Cancel
          </button>
          <button className="btn ai">Draft the concept</button>
        </div>
      </form>
    ),
    true,
  );
}

/** shows the drafted concept; resolves true when the person wants it created */
function reviewDraft(r: FromText) {
  return openModal<boolean>(
    close => (
      <div>
        <h3>{r.title}</h3>
        <p>
          <b>{r.summary?.pill}</b>
        </p>
        {r.summary?.problem && <p>{r.summary.problem}</p>}
        <h4>Service elements</h4>
        <ul>
          {(r.elements || []).map((e, i) => (
            <li key={i}>
              <b>{e.name}</b> {e.desc}
            </li>
          ))}
        </ul>
        {(r.questions || []).length > 0 && (
          <>
            <h4>Open questions</h4>
            <ul>
              {r.questions.map(q => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </>
        )}
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => close(false)}>
            Discard
          </button>
          <button type="button" className="btn pri" onClick={() => close(true)}>
            Create the concept (Drafted)
          </button>
        </div>
      </div>
    ),
    true,
  );
}

/** creates the concept as Drafted, with ids for its elements and questions */
function createFromDraft(r: FromText, next: number) {
  const b = blankConcept(next);
  return write(() =>
    api.create<Concept>(
      'concepts',
      {
        ...b,
        title: r.title || 'New concept',
        summary: { ...b.summary!, ...(r.summary || {}) },
        elements: (r.elements || []).map(e => ({ id: rid('el'), name: e.name, desc: e.desc || '', caps: [] })),
        flow: r.flow || [],
        kpis: r.kpis || [],
        external: r.external || [],
        questions: (r.questions || []).map(q => ({
          id: rid('q'),
          q,
          impact: '',
          decision: '',
          state: 'open' as const,
        })),
      },
      '✦ Concept drafted from a text',
    ),
  );
}

/* ---------- capabilities from a goal ---------- */
type Derived = { title: string; why: string; contribution: string; lanes: string[]; q: string; sel: boolean };
export function DeriveBtn({ g }: { g: Goal }) {
  if (!aiReady()) return null;
  const go = async () => {
    const r = await runAi<{ capabilities: Omit<Derived, 'sel'>[] }>('derive', { goalId: g.id });
    if (!r) return;
    const lanes = new Set(api.data.lanes.keys());
    const list = (r.capabilities || []).map(c => ({
      ...c,
      q: isQ(c.q) ? c.q : qAdd(qNow(), 1),
      lanes: (c.lanes || []).filter(l => lanes.has(l)),
      sel: true,
    }));
    const pick = await openModal<Derived[]>(close => <DerivePick g={g} list={list} onDone={close} />, true);
    if (!pick) {
      aiFeedback('derive', g.title);
      return;
    }
    if (!pick.length) return;
    const ok = await write(async () => {
      for (const c of pick)
        await api.create<Card>(
          'cards',
          {
            kind: 'capability',
            title: c.title,
            q: c.q,
            lanes: c.lanes,
            status: 'backlog',
            goal: g.id,
            concepts: [],
            deliverables: [],
            prereqs: [],
            spec: {
              goal: '',
              why: c.why,
              who: '',
              scope: [],
              ac: [],
              success: c.contribution ? [c.contribution] : [],
              out: [],
              notes: '',
            },
            legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' },
            ai: ['spec.why', 'spec.success'],
            aiPrev: { 'spec.why': '', 'spec.success': [] },
          } as Partial<Card>,
          `✦ Derived from goal ${g.id}`,
        );
      return true;
    });
    if (ok) toast(`${pick.length} capability(ies) added to the backlog, linked to ${g.id}.`);
  };
  return (
    <button type="button" className="btn sm ai" onClick={go}>
      ✦ Derive capabilities
    </button>
  );
}
function DerivePick({ g, list, onDone }: { g: Goal; list: Derived[]; onDone: (v?: Derived[]) => void }) {
  const [s, setS] = useState(list);
  const up = (i: number, p: Partial<Derived>) => setS(s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  return (
    <div>
      <h3>
        ✦ Capabilities for {g.id} “{g.title}”
      </h3>
      <p className="hint">They go to the backlog with the goal linked; the AI text stays marked until reviewed.</p>
      {s.map((c, i) => (
        <div key={i} className="opt">
          <label className="chk">
            <input type="checkbox" checked={c.sel} onChange={e => up(i, { sel: e.target.checked })} />{' '}
            <b>{qLabel(c.q)}</b>
          </label>
          <label className="field">
            Title
            <input value={c.title} onChange={e => up(i, { title: e.target.value })} />
          </label>
          <p className="hint">
            {c.why} {c.contribution}
          </p>
        </div>
      ))}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Discard
        </button>
        <button type="button" className="btn pri" onClick={() => onDone(s.filter(x => x.sel))}>
          Add selected
        </button>
      </div>
    </div>
  );
}
