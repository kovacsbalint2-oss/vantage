import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  DECISION_STATUS,
  decisionBlocks,
  decisionCleanup,
  decisionDue,
  decisionItems,
  decisionLate,
  decisionOpen,
  decisionPriority,
  qAdd,
  qIdx,
  qLabel,
  qNow,
  type Concept,
  type Decision,
  type Proposal,
  type Question,
} from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { aiFeedback, aiReady, runAi } from '../aiui';
import { openModal, toast, write } from '../ui';
import { Text, Tabs, useBuffer } from '../components/kit';
import { openCard } from './CardDrawer';
import { conceptLink } from './Concepts';

/* decision panel state */
let openId: string | null = null;
const ls = new Set<() => void>();
let v = 0;
export function openDecision(id: string | null) {
  openId = id;
  v++;
  ls.forEach(l => l());
}
const useOpen = () => {
  useSyncExternalStore(
    f => {
      ls.add(f);
      return () => {
        ls.delete(f);
      };
    },
    () => v,
  );
  return openId;
};
const ctitle = (k: string) => api.data.concepts.get(k)?.title || '—';
type T = 'road' | 'questions' | 'table';
/** state and actions of DecisionsView */
function useDecisionsViewState() {
  const a = useApi();
  const [tab, setTab] = useState<T>('road');
  const decs = [...a.data.decisions.values()];
  const clean = decisionCleanup(decs, a.data.cards, a.data.concepts);
  const add = async () => {
    const r = await write(() =>
      api.create<Decision>('decisions', {
        title: 'New decision',
        subject: '',
        rationale: '',
        status: 'Planned',
        maker: '',
        preparer: '',
        proposal: '',
        want: '',
        consequence: '',
        mitigation: '',
        impact: '',
        legal: '',
        concepts: [],
        cards: [],
        goals: [],
      }),
    );
    if (r) openDecision(r.id);
  };
  return { a, tab, setTab, clean, add };
}
type DecisionsViewState = ReturnType<typeof useDecisionsViewState>;

export function DecisionsView() {
  const state = useDecisionsViewState();
  const { a, tab, setTab, add } = state;
  return (
    <section className="view">
      <header className="vrow">
        <h1>Decisions</h1>
        <span className="sp" />
        {a.canWrite && (
          <button type="button" className="btn sm pri" onClick={add}>
            + Decision
          </button>
        )}
      </header>
      <CleanupNotice state={state} />
      <Tabs<T>
        tabs={[
          ['road', 'Decision roadmap'],
          ['questions', 'Questions to decide'],
          ['table', 'All decisions'],
        ]}
        cur={tab}
        onPick={setTab}
        label="Decision views"
      />
      {tab === 'road' && <DecRoad />}
      {tab === 'questions' && <Questions />}
      {tab === 'table' && <DecTable />}
      <DecisionPanel />
    </section>
  );
}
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

function DecRoad() {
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

function Questions() {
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
function Cell({ v, onSave, ro }: { v: string; onSave: (t: string) => void; ro: boolean }) {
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
function DecTable() {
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
/** state and actions of Prep */
function usePrepState({ d, ro }: { d: Decision; ro: boolean }) {
  const init = d.prep || { context: '', situation: '', options: [] };
  const [p, setP, changed] = useBuffer(init, `prep-${d.id}`);
  return { d, ro, init, p, setP, changed };
}
type PrepState = ReturnType<typeof usePrepState>;

function Prep({ d, ro }: { d: Decision; ro: boolean }) {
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
async function recordDecision(d: Decision) {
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
async function delayScenario(d: Decision) {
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
function CleanupNotice({ state }: { state: DecisionsViewState }) {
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
