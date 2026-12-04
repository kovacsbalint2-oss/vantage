import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import {
  CONCEPT_STATUS,
  STATUS,
  decisionBlocks,
  decisionDue,
  decisionOpen,
  deliverablePeriod,
  impactOf,
  qAdd,
  qIdx,
  qLabel,
  qNow,
  type Card,
  type Concept,
  type Decision,
  type Deliverable,
  type Element,
  type Kpi,
  type Collection,
} from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { confirmLeave, openModal, toast, write } from '../ui';
import { Lines, Rows, Tabs, Text, rid, useBuffer } from '../components/kit';
import { openCard } from './CardDrawer';
import { openDecision } from './Decisions';
import { ConceptFromText } from './AiDrafts';
import { ElementMocks } from './Mockups';
import { OnePagerPanel } from './OnePagerPanel';

export const conceptLink = (id: string) => `#/concepts/${id}`;
const useSub = () => {
  const get = () => location.hash.replace(/^#\/?/, '').split('/')[1] || '';
  const [s, set] = useState(get);
  useEffect(() => {
    const h = () => set(get());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return s;
};
const half = (q: string) => `20${q.slice(0, 2)} H${+q[3] <= 2 ? 1 : 2}`;
export const blankConcept = (priority: number): Partial<Concept> => ({
  title: 'New concept',
  status: 'Drafted',
  priority,
  summary: { pill: '', problem: '', goal: '', why: '', value: '' },
  kpis: [],
  vision: '',
  elements: [],
  flow: [],
  notDoing: [],
  deliverables: [],
  followOns: [],
  external: [],
  legal: { state: '', notes: '' },
  questions: [],
});
const cardsOf = (k: string) => [...api.data.cards.values()].filter(c => c.concepts.includes(k) && c.kind !== 'moment');

export function ConceptsView() {
  const sub = useSub();
  return sub ? <ConceptPage id={sub} /> : <ConceptList />;
}

/** state and actions of ConceptList */
function useConceptListState() {
  const a = useApi();
  const [by, setBy] = useState<'priority' | 'status' | 'half'>('priority');
  const list = [...a.data.concepts.values()].sort((x, y) => x.priority - y.priority);
  const first = (k: string) =>
    cardsOf(k)
      .map(c => c.q)
      .sort((x, y) => qIdx(x) - qIdx(y))[0];
  const groups: [string, Concept[]][] =
    by === 'priority'
      ? [['Priority order', list]]
      : by === 'status'
        ? CONCEPT_STATUS.map(s => [s, list.filter(c => c.status === s)] as [string, Concept[]]).filter(g => g[1].length)
        : Object.entries(
            list.reduce<Record<string, Concept[]>>((m, c) => {
              const q = first(c.id);
              const k = q ? half(q) : 'Not scheduled';
              (m[k] ||= []).push(c);
              return m;
            }, {}),
          ).sort();
  const swap = async (i: number, d: number) => {
    const x = list[i],
      y = list[i + d];
    if (!y) return;
    await write(() =>
      api.batch([
        { col: 'concepts', id: x.id, set: { priority: y.priority }, reason: 'Priority order changed' },
        { col: 'concepts', id: y.id, set: { priority: x.priority }, reason: 'Priority order changed' },
      ]),
    );
  };
  const add = async () => {
    const r = await write(() =>
      api.create<Concept>('concepts', blankConcept(Math.max(0, ...list.map(c => c.priority)) + 1)),
    );
    if (r) location.hash = conceptLink(r.id);
  };
  return { a, by, setBy, list, groups, swap, add };
}
type ConceptListState = ReturnType<typeof useConceptListState>;

function ConceptList() {
  const state = useConceptListState();
  const { a, by, setBy, list, groups, add } = state;
  return (
    <section className="view">
      <header className="vrow">
        <h1>Concepts</h1>
        <span className="sp" />
        <a className="btn sm ghost" href="/api/export/concepts" download>
          Export all (HTML)
        </a>
        <ConceptFromText next={Math.max(0, ...list.map(c => c.priority)) + 1} />
        {a.canWrite && (
          <button type="button" className="btn pri sm" onClick={add}>
            + New concept
          </button>
        )}
      </header>
      <p className="hint">
        What we build and why. The priority order is used by the strategic roadmap view, the service timeline and the
        exports.
      </p>
      <div className="tools" role="group" aria-label="Group by">
        {(['priority', 'status', 'half'] as const).map(g => (
          <button key={g} type="button" className={`chipbtn${by === g ? ' on' : ''}`} onClick={() => setBy(g)}>
            {g === 'half' ? 'Half-year' : g === 'status' ? 'Status' : 'Priority'}
          </button>
        ))}
      </div>
      {groups.map(([g, cs]) => (
        <ConceptGroup state={state} key={g} g={g} cs={cs} />
      ))}
      {!list.length && <p className="empty">No concept yet. Start with “New concept”.</p>}
    </section>
  );
}

type TabK = 'summary' | 'solution' | 'schedule' | 'followons' | 'deps' | 'onepager';
const TABS: [TabK, string][] = [
  ['summary', 'Executive summary'],
  ['solution', 'Proposed solution'],
  ['schedule', 'Schedule'],
  ['followons', 'Follow-on solutions'],
  ['deps', 'Dependencies and legal'],
  ['onepager', 'One-pager'],
];
export function toClarify(k: Concept): string[] {
  const out: string[] = [];
  if (!k.summary.pill) out.push('one-sentence summary');
  if (!k.summary.problem) out.push('problem');
  if (!k.kpis.length) out.push('success measures');
  k.kpis.forEach(x => {
    if (!x.target || /clarify/i.test(x.target)) out.push(`target of “${x.name}”`);
  });
  if (!k.deliverables.length) out.push('deliverables');
  k.deliverables.forEach(d => {
    if (!d.exit) out.push(`exit criterion of “${d.name}”`);
    if (!deliverablePeriod(api.data.cards.values(), d.id, d.plannedQ).from) out.push(`period of “${d.name}”`);
  });
  if (!k.legal.state) out.push('legal readiness');
  return out;
}
function ConceptPage({ id }: { id: string }) {
  const a = useApi();
  const k = a.data.concepts.get(id);
  const [tab, setTab] = useState<TabK>('summary');
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    setEdit(false);
  }, [id, tab]);
  if (!k)
    return (
      <section className="view">
        <p>
          <a href="#/concepts">← Concepts</a>
        </p>
        <p>This concept does not exist (any more). Deleted concepts can be restored from the Trash.</p>
      </section>
    );
  const ro = !a.canWrite;
  const pick = (t: TabK) => {
    if (edit && !confirmLeave()) return;
    setTab(t);
  };
  return (
    <section className="view concept">
      <p>
        <a href="#/concepts">← Concepts</a>
      </p>
      <ConceptHeader k={k} ro={ro} />
      <Tabs tabs={TABS} cur={tab} onPick={pick} label="Concept parts" />
      <div className="tabp" role="tabpanel">
        {!ro && tab !== 'onepager' && !edit && (
          <button type="button" className="btn sm edit" onClick={() => setEdit(true)}>
            Edit
          </button>
        )}
        <TabContent k={k} tab={tab} edit={edit} done={() => setEdit(false)} />
      </div>
    </section>
  );
}

type Part = (p: { k: Concept }) => ReactElement;
type PartEdit = (p: { k: Concept; done: () => void }) => ReactElement;
/** the view and the edit form of each tab */
const PARTS: Record<Exclude<TabK, 'onepager'>, [Part, PartEdit]> = {
  summary: [SummaryView, SummaryEdit],
  solution: [SolutionView, SolutionEdit],
  schedule: [ScheduleView, ScheduleEdit],
  followons: [FollowView, FollowEdit],
  deps: [DepsView, DepsEdit],
};
function TabContent({ k, tab, edit, done }: { k: Concept; tab: TabK; edit: boolean; done: () => void }) {
  if (tab === 'onepager') return <OnePagerPanel k={k} fallback={<OnePager k={k} />} />;
  const [View, Edit] = PARTS[tab];
  return edit ? <Edit k={k} done={done} /> : <View k={k} />;
}

/** title, status, counts and actions of a concept */
function ConceptHeader({ k, ro }: { k: Concept; ro: boolean }) {
  const cs = cardsOf(k.id);
  const clar = toClarify(k);
  const openQ = k.questions.filter(q => q.state === 'open').length;
  const setStatus = (s: Concept['status']) =>
    write(f =>
      api.patch<Concept>(
        'concepts',
        k.id,
        { status: s, statusBy: api.name, statusAt: new Date().toISOString() },
        `Status → ${s}`,
        f,
      ),
    );
  return (
    <header className="chead">
      <span className="kick">Service concept</span>
      <h1>{k.title}</h1>
      {k.summary.pill && <p className="pill">{k.summary.pill}</p>}
      <div className="cbadges">
        <label className="cstsel">
          Concept
          <select value={k.status} disabled={ro} onChange={e => setStatus(e.target.value as Concept['status'])}>
            {CONCEPT_STATUS.map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {k.statusBy && (
          <span className="hint">
            set by {k.statusBy}, {new Date(k.statusAt || '').toLocaleDateString('en-GB')}
          </span>
        )}
        <a className="btn sm ghost" href={`/api/export/concepts?ids=${encodeURIComponent(k.id)}`} download>
          Export HTML
        </a>
        <span className="tag">
          Development:{' '}
          {STATUS.filter(s => cs.some(c => c.status === s.id))
            .map(s => `${s.label} ${cs.filter(c => c.status === s.id).length}`)
            .join(' · ') || 'no items'}
        </span>
        <button type="button" className={`tag${clar.length ? ' warn' : ''}`} onClick={() => showToClarify(clar)}>
          To clarify: {clar.length}
        </button>
        <span className="tag">Open questions: {openQ}</span>
        <span className="sp" />
        <button type="button" className="btn sm ghost" onClick={copyPageLink}>
          Share link
        </button>
        <button type="button" className="btn sm ghost" onClick={() => showVersions(k)}>
          Earlier versions
        </button>
        {!ro && (
          <button type="button" className="btn sm danger" onClick={() => deleteConcept(k)}>
            Delete
          </button>
        )}
      </div>
      {k.status === 'Accepted' && !ro && (
        <p className="hint">Accepted concept: every change creates a new version you can restore.</p>
      )}
    </header>
  );
}
/* ---------- save helper for the edit forms ---------- */
function EditForm<T extends Partial<Concept>>({
  k,
  init,
  done,
  children,
  what,
}: {
  k: Concept;
  init: T;
  done: () => void;
  what: string;
  children: (v: T, set: (p: Partial<T>) => void) => ReactNode;
}) {
  const [v, setV, changed, reset] = useBuffer<T>(init, `concept-${k.id}-${what}`);
  const save = async () => {
    const r = await write(f => api.patch<Concept>('concepts', k.id, v as Partial<Concept>, `${what} edited`, f));
    if (r) {
      toast('Saved.');
      done();
    }
  };
  return (
    <form
      className="cedit"
      onSubmit={e => {
        e.preventDefault();
        save();
      }}
    >
      {children(v, p => setV({ ...v, ...p }))}
      <div className="acts sticky">
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            if (!changed || confirm('Discard your changes?')) {
              reset();
              done();
            }
          }}
        >
          Cancel
        </button>
        <button className="btn pri" disabled={!changed}>
          Save
        </button>
      </div>
    </form>
  );
}
const P = ({ t, children }: { t: string; children: ReactNode }) => (
  <section className="cpart">
    <h3>{t}</h3>
    {children}
  </section>
);
const Txt = ({ v }: { v: string }) => (v ? <p className="pre">{v}</p> : <p className="missing">Not written yet.</p>);
function SummaryView({ k }: { k: Concept }) {
  const s = k.summary;
  const goals = api.data.strategy.get('main')?.goals || [];
  const gs = [
    ...new Set(
      cardsOf(k.id)
        .map(c => c.goal)
        .filter(Boolean),
    ),
  ]
    .map(g => goals.find(x => x.id === g))
    .filter(Boolean);
  return (
    <div className="grid2">
      <P t="Problem">
        <Txt v={s.problem} />
      </P>
      <P t="Goal">
        <Txt v={s.goal} />
      </P>
      <P t="Why now">
        <Txt v={s.why} />
      </P>
      <P t="Value for users">
        <Txt v={s.value} />
      </P>
      <P t="Success measures">
        {k.kpis.length ? (
          <table className="tbl">
            <thead>
              <tr>
                <th>Measure</th>
                <th>What it measures</th>
                <th>Baseline</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              {k.kpis.map((x, i) => (
                <tr key={i}>
                  <td>{x.name}</td>
                  <td>{x.what}</td>
                  <td>{x.base || '—'}</td>
                  <td>{x.target || <span className="missing">to clarify</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="missing">No measure yet.</p>
        )}
      </P>
      <P t="Strategic goals">
        {gs.length ? (
          <ul>
            {gs.map(g => (
              <li key={g!.id}>
                <b>{g!.id}</b> {g!.title}
              </li>
            ))}
          </ul>
        ) : (
          <p className="missing">None of its roadmap items serves a strategic goal.</p>
        )}
      </P>
    </div>
  );
}
function SummaryEdit({ k, done }: { k: Concept; done: () => void }) {
  return (
    <EditForm k={k} done={done} what="Executive summary" init={{ title: k.title, summary: k.summary, kpis: k.kpis }}>
      {(v, set) => (
        <>
          <Text label="Title" value={v.title!} onChange={t => set({ title: t })} />
          <Text
            label="Key message"
            hint="one sentence"
            value={v.summary!.pill}
            onChange={t => set({ summary: { ...v.summary!, pill: t } })}
          />
          <div className="grid2">
            <Text
              area
              label="Problem"
              value={v.summary!.problem}
              onChange={t => set({ summary: { ...v.summary!, problem: t } })}
            />
            <Text
              area
              label="Goal"
              value={v.summary!.goal}
              onChange={t => set({ summary: { ...v.summary!, goal: t } })}
            />
            <Text
              area
              label="Why now"
              value={v.summary!.why}
              onChange={t => set({ summary: { ...v.summary!, why: t } })}
            />
            <Text
              area
              label="Value for users"
              value={v.summary!.value}
              onChange={t => set({ summary: { ...v.summary!, value: t } })}
            />
          </div>
          <Rows<Kpi>
            label="Success measures"
            items={v.kpis!}
            onChange={x => set({ kpis: x })}
            blank={() => ({ name: '', what: '', base: '', target: '' })}
            render={(x, s) => (
              <div className="grid4">
                <Text label="Measure" value={x.name} onChange={t => s({ name: t })} />
                <Text label="What it measures" value={x.what} onChange={t => s({ what: t })} />
                <Text label="Baseline" value={x.base} onChange={t => s({ base: t })} />
                <Text
                  label="Target"
                  hint="with source; else leave empty"
                  value={x.target}
                  onChange={t => s({ target: t })}
                />
              </div>
            )}
          />
        </>
      )}
    </EditForm>
  );
}
const ROLE = { core: 'core', extension: 'extension', condition: 'precondition' } as const;
function SolutionView({ k }: { k: Concept }) {
  return (
    <>
      <P t="Long-term vision">
        <Txt v={k.vision} />
      </P>
      <P t="Service elements">
        {k.elements.length ? (
          <div className="els">
            {k.elements.map(e => (
              <article key={e.id} className="el">
                <h4>{e.name}</h4>
                <p>{e.desc}</p>
                <ElementMocks k={k} elId={e.id} />
                <ul>
                  {e.caps.map(x => {
                    const c = api.data.cards.get(x.cardId);
                    return c ? (
                      <li key={x.cardId}>
                        <button type="button" className="linkish" onClick={() => openCard(c.id)}>
                          {c.title}
                        </button>{' '}
                        <span className="tag">{ROLE[x.role]}</span> <span className="hint">{qLabel(c.q)}</span>
                      </li>
                    ) : null;
                  })}
                  {!e.caps.length && <li className="missing">No capability linked.</li>}
                </ul>
              </article>
            ))}
          </div>
        ) : (
          <p className="missing">No service element yet.</p>
        )}
      </P>
      <P t="How it works">
        {k.flow.length ? (
          <ol>
            {k.flow.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ol>
        ) : (
          <p className="missing">No flow yet.</p>
        )}
      </P>
      <P t="What it does not do">
        {k.notDoing.length ? (
          <ul>
            {k.notDoing.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        ) : (
          <p className="missing">Not written yet.</p>
        )}
      </P>
    </>
  );
}
function SolutionEdit({ k, done }: { k: Concept; done: () => void }) {
  const caps = [...api.data.cards.values()]
    .filter(c => c.kind !== 'moment')
    .sort((x, y) => x.title.localeCompare(y.title));
  return (
    <EditForm
      k={k}
      done={done}
      what="Proposed solution"
      init={{ vision: k.vision, elements: k.elements, flow: k.flow, notDoing: k.notDoing }}
    >
      {(v, set) => (
        <>
          <Text area label="Long-term vision" value={v.vision!} onChange={t => set({ vision: t })} />
          <Rows<Element>
            label="Service elements"
            items={v.elements!}
            onChange={x => set({ elements: x })}
            blank={() => ({ id: rid('e'), name: '', desc: '', caps: [] })}
            render={(e, s) => (
              <>
                <div className="grid2">
                  <Text label="Name" value={e.name} onChange={t => s({ name: t })} />
                  <Text label="Description" value={e.desc} onChange={t => s({ desc: t })} />
                </div>
                <ElementCaps e={e} caps={caps} onChange={c => s({ caps: c })} />
              </>
            )}
          />
          <Lines label="How it works" hint="one step per line" value={v.flow!} onChange={x => set({ flow: x })} />
          <Lines label="What it does not do" value={v.notDoing!} onChange={x => set({ notDoing: x })} />
        </>
      )}
    </EditForm>
  );
}
/** the capabilities that realise a service element, each with its role */
function ElementCaps({ e, caps, onChange }: { e: Element; caps: Card[]; onChange: (c: Element['caps']) => void }) {
  return (
    <div className="caps">
      {e.caps.map((x, i) => (
        <span key={i} className="capr">
          <select
            value={x.cardId}
            onChange={ev => onChange(e.caps.map((y, j) => (j === i ? { ...y, cardId: ev.target.value } : y)))}
            aria-label="Capability"
          >
            {caps.map(c => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <select
            value={x.role}
            onChange={ev =>
              onChange(e.caps.map((y, j) => (j === i ? { ...y, role: ev.target.value as typeof x.role } : y)))
            }
            aria-label="Role"
          >
            <option value="core">core</option>
            <option value="extension">extension</option>
            <option value="condition">precondition</option>
          </select>
          <button
            type="button"
            className="ib"
            aria-label="Unlink"
            onClick={() => onChange(e.caps.filter((_, j) => j !== i))}
          >
            ✕
          </button>
        </span>
      ))}
      <button
        type="button"
        className="btn sm ghost"
        onClick={() => caps[0] && onChange([...e.caps, { cardId: caps[0].id, role: 'core' }])}
      >
        + Link a capability
      </button>
    </div>
  );
}
const DTYPE: Record<string, string> = {
  preparation: 'preparation',
  'first-release': 'first release',
  extension: 'extension',
  live: 'already live',
  conditional: 'conditional',
};
/** state and actions of ScheduleView */
function useScheduleViewState({ k }: { k: Concept }) {
  const a = useApi();
  const ro = !a.canWrite;
  const cs = cardsOf(k.id);
  const ids = new Set(k.deliverables.map(d => d.id));
  const unbound = cs.filter(c => !c.deliverables.some(d => ids.has(d)));
  const allD = new Set([...a.data.concepts.values()].flatMap(x => x.deliverables.map(d => d.id)));
  const broken = cs.filter(c => c.deliverables.some(d => !allD.has(d)));
  const qs = [...new Set(cs.map(c => c.q))].sort((x, y) => qIdx(x) - qIdx(y));
  const lanes = [...a.data.lanes.values()]
    .filter(l => cs.some(c => c.lanes.includes(l.id)))
    .sort((x, y) => x.order - y.order);
  return { k, a, ro, cs, unbound, broken, qs, lanes };
}
type ScheduleViewState = ReturnType<typeof useScheduleViewState>;

function ScheduleView({ k }: { k: Concept }) {
  const state = useScheduleViewState({ k });
  const { unbound, broken } = state;
  return (
    <>
      <ScheduleFlow state={state} />
      {(unbound.length > 0 || broken.length > 0) && (
        <div className="note">
          <b>Capabilities not bound to a deliverable</b>
          <ul>
            {unbound.map(c => (
              <li key={c.id}>
                <button type="button" className="linkish" onClick={() => openCard(c.id)}>
                  {c.title}
                </button>
              </li>
            ))}
            {broken.map(c => (
              <li key={c.id}>
                <button type="button" className="linkish" onClick={() => openCard(c.id)}>
                  {c.title}
                </button>{' '}
                — bound to a deliverable that no longer exists
              </li>
            ))}
          </ul>
        </div>
      )}
      <ScheduleItems state={state} />
    </>
  );
}
function ScheduleEdit({ k, done }: { k: Concept; done: () => void }) {
  return (
    <EditForm k={k} done={done} what="Schedule" init={{ deliverables: k.deliverables }}>
      {(v, set) => (
        <Rows<Deliverable>
          label="Deliverables"
          items={v.deliverables!}
          onChange={x => set({ deliverables: x })}
          blank={() => ({ id: rid('d'), name: '', type: '', content: '', exit: '', deps: '' })}
          render={(d, s) => (
            <>
              <div className="grid2">
                <Text label="Name" hint="what it creates" value={d.name} onChange={t => s({ name: t })} />
                <label className="field">
                  Type
                  <select value={d.type} onChange={e => s({ type: e.target.value as Deliverable['type'] })}>
                    <option value="">— choose —</option>
                    {Object.entries(DTYPE).map(([x, l]) => (
                      <option key={x} value={x}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <Text area label="Content" value={d.content} onChange={t => s({ content: t })} />
              <div className="grid2">
                <Text label="Exit criterion" value={d.exit} onChange={t => s({ exit: t })} />
                <Text label="Depends on" value={d.deps} onChange={t => s({ deps: t })} />
              </div>
              <label className="field">
                Planned quarter{' '}
                <span className="hint">
                  used only while no capability is bound; then the period comes from the capabilities
                </span>
                <input
                  value={d.plannedQ || ''}
                  placeholder={qNow()}
                  onChange={e => s({ plannedQ: e.target.value.trim() || undefined })}
                />
              </label>
            </>
          )}
        />
      )}
    </EditForm>
  );
}
async function bindCaps(k: Concept, d: Deliverable) {
  const caps = [...api.data.cards.values()]
    .filter(c => c.kind !== 'moment')
    .sort(
      (x, y) =>
        (y.concepts.includes(k.id) ? 1 : 0) - (x.concepts.includes(k.id) ? 1 : 0) || x.title.localeCompare(y.title),
    );
  const sel = await openModal<string[]>(close => <BindForm k={k} d={d} caps={caps} onDone={close} />, true);
  if (!sel) return;
  const ops = caps
    .filter(c => sel.includes(c.id) !== c.deliverables.includes(d.id))
    .map(c => ({
      col: 'cards' as const,
      id: c.id,
      set: {
        deliverables: sel.includes(c.id) ? [...c.deliverables, d.id] : c.deliverables.filter(x => x !== d.id),
        ...(sel.includes(c.id) && !c.concepts.includes(k.id) ? { concepts: [...c.concepts, k.id] } : {}),
      },
      reason: `${sel.includes(c.id) ? 'Bound to' : 'Unbound from'} deliverable “${d.name}”`,
    }));
  if (ops.length && (await write(() => api.batch(ops)))) toast('Binding saved. The period follows the capabilities.');
}
function BindForm({
  k,
  d,
  caps,
  onDone,
}: {
  k: Concept;
  d: Deliverable;
  caps: Card[];
  onDone: (v?: string[]) => void;
}) {
  const [sel, setSel] = useState<string[]>(caps.filter(c => c.deliverables.includes(d.id)).map(c => c.id));
  const qs = caps
    .filter(c => sel.includes(c.id))
    .map(c => c.q)
    .sort((x, y) => qIdx(x) - qIdx(y));
  const other = (c: Card) =>
    [...api.data.concepts.values()].flatMap(x =>
      x.deliverables.filter(y => y.id !== d.id && c.deliverables.includes(y.id)).map(y => `${x.title}: ${y.name}`),
    );
  return (
    <div>
      <h3>Capabilities of “{d.name}”</h3>
      <p className="hint">
        A deliverable can have several capabilities, and a capability can belong to several deliverables. New period:{' '}
        <b>{qs.length ? `${qLabel(qs[0])} – ${qLabel(qs[qs.length - 1])}` : 'none'}</b>
      </p>
      <ul className="bind">
        {caps.map(c => (
          <li key={c.id}>
            <label>
              <input
                type="checkbox"
                checked={sel.includes(c.id)}
                onChange={e => setSel(e.target.checked ? [...sel, c.id] : sel.filter(x => x !== c.id))}
              />{' '}
              {c.title}{' '}
              <span className="hint">
                {qLabel(c.q)}
                {c.concepts.includes(k.id) ? '' : ' · other concept'}
                {other(c).length ? ` · also: ${other(c).join(', ')}` : ''}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancel
        </button>
        <button type="button" className="btn pri" onClick={() => onDone(sel)}>
          Save
        </button>
      </div>
    </div>
  );
}
async function shiftDeliverable(k: Concept, d: Deliverable) {
  const p = deliverablePeriod(api.data.cards.values(), d.id);
  const moves = (n: number) => p.cards.map(c => ({ id: c.id, to: qAdd(c.q, n) }));
  const r = await openModal<{ n: number; reason: string; pick: string[] }>(
    close => <ShiftForm k={k} d={d} p={p.cards} moves={moves} onDone={close} />,
    true,
  );
  if (!r) return;
  const sh = impactOf(api.data.cards, moves(r.n)).filter(s => r.pick.includes(s.id));
  const ops = moves(r.n)
    .map(m => ({
      col: 'cards' as const,
      id: m.id,
      set: { q: m.to },
      reason: `${r.reason} (deliverable “${d.name}” shifted)`,
      action: 'move' as const,
    }))
    .concat(
      sh.map(s => ({
        col: 'cards' as const,
        id: s.id,
        set: { q: s.to },
        reason: `${r.reason} (${s.reason})`,
        action: 'move' as const,
      })),
    );
  if (await write(() => api.batch(ops), 'shifting')) toast(`Shifted ${ops.length} item(s).`);
}
/** state and actions of ShiftForm */
function useShiftFormState({
  k,
  d,
  moves,
}: {
  k: Concept;
  d: Deliverable;
  moves: (n: number) => { id: string; to: string }[];
}) {
  const [n, setN] = useState(1);
  const sh = impactOf(api.data.cards, moves(n));
  const [reason, setReason] = useState('');
  const others = [...api.data.concepts.values()]
    .flatMap(c =>
      c.deliverables
        .filter(x => x.id !== d.id)
        .map(x => ({ c, x, before: deliverablePeriod(api.data.cards.values(), x.id) })),
    )
    .filter(o => o.before.cards.some(c => moves(n).some(m => m.id === c.id) || sh.some(s => s.id === c.id)));
  const [pick, setPick] = useState<string[]>([]);
  useEffect(() => {
    setPick(sh.filter(s => s.depth === 1 || s.kind === 'paired').map(s => s.id));
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { k, n, setN, sh, reason, setReason, others, pick, setPick };
}
type ShiftFormState = ReturnType<typeof useShiftFormState>;

function ShiftForm({
  k,
  d,
  p,
  moves,
  onDone,
}: {
  k: Concept;
  d: Deliverable;
  p: Card[];
  moves: (n: number) => { id: string; to: string }[];
  onDone: (v?: { n: number; reason: string; pick: string[] }) => void;
}) {
  const state = useShiftFormState({ k, d, moves });
  const { n, setN, reason, setReason, pick } = state;
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        if (reason.trim()) onDone({ n, reason: reason.trim(), pick });
      }}
    >
      <h3>Shift “{d.name}”</h3>
      <label className="field">
        By
        <select value={n} onChange={e => setN(+e.target.value)}>
          {[-4, -3, -2, -1, 1, 2, 3, 4].map(x => (
            <option key={x} value={x}>
              {x > 0 ? `${x} quarter(s) later` : `${-x} quarter(s) earlier`}
            </option>
          ))}
        </select>
      </label>
      <p>
        All {p.length} bound capabilities move together:{' '}
        {p.map(c => `${c.title} (${qLabel(c.q)} → ${qLabel(qAdd(c.q, n))})`).join('; ')}
      </p>
      {k.status === 'Accepted' && <p className="warnline">⚠ The schedule of an accepted concept changes.</p>}
      <ShiftImpact state={state} />
      <label className="field">
        Reason (goes into the log)
        <textarea required rows={2} value={reason} onChange={e => setReason(e.target.value)} />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancel
        </button>
        <button className="btn pri">Shift</button>
      </div>
    </form>
  );
}
async function newCapability(k: Concept, delivId?: string) {
  const r = await openModal<{ title: string; d: string; q: string; lane: string }>(close => (
    <NewCapForm k={k} d={delivId} onDone={close} />
  ));
  if (!r) return;
  const c = await write(() =>
    api.create<Card>(
      'cards',
      {
        kind: 'capability',
        title: r.title,
        q: r.q,
        lanes: r.lane ? [r.lane] : [],
        status: 'backlog',
        concepts: [k.id],
        deliverables: [r.d],
        prereqs: [],
        spec: { goal: '', why: '', who: '', scope: [], ac: [], success: [], out: [], notes: '' },
        legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' },
      },
      `New capability from concept “${k.title}”`,
    ),
  );
  if (c) {
    toast('Capability created in Backlog.');
    openCard(c.id);
  }
}
function NewCapForm({
  k,
  d,
  onDone,
}: {
  k: Concept;
  d?: string;
  onDone: (v?: { title: string; d: string; q: string; lane: string }) => void;
}) {
  const lanes = [...api.data.lanes.values()].sort((x, y) => x.order - y.order);
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onDone({
          title: String(f.get('t')).trim(),
          d: String(f.get('d')),
          q: String(f.get('q')),
          lane: String(f.get('l')),
        });
      }}
    >
      <h3>New capability for “{k.title}”</h3>
      <label className="field">
        Name
        <input name="t" required autoFocus />
      </label>
      <label className="field">
        Deliverable (required)
        <select name="d" required defaultValue={d || ''}>
          <option value="" disabled>
            — choose —
          </option>
          {k.deliverables.map(x => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid2">
        <label className="field">
          Quarter
          <input name="q" required defaultValue={qNow()} pattern="\d\dQ[1-4]" title="e.g. 27Q1" />
        </label>
        <label className="field">
          Lane
          <select name="l">
            {lanes.map(l => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!k.deliverables.length && <p className="warnline">Add a deliverable on the Schedule tab first.</p>}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancel
        </button>
        <button className="btn pri" disabled={!k.deliverables.length}>
          Create
        </button>
      </div>
    </form>
  );
}
function FollowView({ k }: { k: Concept }) {
  return (
    <>
      <p className="hint">Later extensions that build on this service — potential, not commitments.</p>
      {k.followOns.length ? (
        <div className="els">
          {k.followOns.map(f => (
            <article key={f.id} className="el">
              <h4>{f.title}</h4>
              <p>{f.desc}</p>
              <p className="hint">
                Value: {f.value || '—'} · Needs: {f.prereq || '—'}
              </p>
            </article>
          ))}
        </div>
      ) : (
        <p className="missing">None yet.</p>
      )}
    </>
  );
}
function FollowEdit({ k, done }: { k: Concept; done: () => void }) {
  return (
    <EditForm k={k} done={done} what="Follow-on solutions" init={{ followOns: k.followOns }}>
      {(v, set) => (
        <Rows
          label="Follow-on solutions"
          items={v.followOns!}
          onChange={x => set({ followOns: x })}
          blank={() => ({ id: rid('f'), title: '', desc: '', value: '', prereq: '' })}
          render={(f, s) => (
            <div className="grid2">
              <Text label="Title" value={f.title} onChange={t => s({ title: t })} />
              <Text label="Needs" value={f.prereq} onChange={t => s({ prereq: t })} />
              <Text area label="Description" value={f.desc} onChange={t => s({ desc: t })} />
              <Text area label="Value" value={f.value} onChange={t => s({ value: t })} />
            </div>
          )}
        />
      )}
    </EditForm>
  );
}
const LEGAL: Record<string, string> = {
  '': 'not rated',
  red: 'Red — blocking issue',
  yellow: 'Yellow — in progress',
  green: 'Green — fine for this stage',
};
/** state and actions of DepsView */
function useDepsViewState({ k }: { k: Concept }) {
  const a = useApi();
  const decs = [...a.data.decisions.values()].filter(d => d.concepts.includes(k.id));
  const add = async () => {
    const r = await write(() =>
      api.create<Decision>(
        'decisions',
        {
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
          concepts: [k.id],
          cards: [],
          goals: [],
        },
        `Decision point for “${k.title}”`,
      ),
    );
    if (r) openDecision(r.id);
  };
  const toggleQ = (i: number) =>
    write(f =>
      api.patch<Concept>(
        'concepts',
        k.id,
        {
          questions: k.questions.map((q, j) =>
            j === i ? { ...q, state: q.state === 'open' ? 'answered' : 'open' } : q,
          ),
        },
        'Question state changed',
        f,
      ),
    );
  return { k, a, decs, add, toggleQ };
}
type DepsViewState = ReturnType<typeof useDepsViewState>;

function DepsView({ k }: { k: Concept }) {
  const state = useDepsViewState({ k });
  return (
    <>
      <DecisionPoints state={state} />
      <DepsDetails state={state} />
    </>
  );
}
function DepsEdit({ k, done }: { k: Concept; done: () => void }) {
  return (
    <EditForm
      k={k}
      done={done}
      what="Dependencies and legal"
      init={{ questions: k.questions, external: k.external, legal: k.legal }}
    >
      {(v, set) => (
        <>
          <Rows
            label="Questions"
            items={v.questions!}
            onChange={x => set({ questions: x })}
            blank={() => ({ id: rid('q'), q: '', impact: '', decision: '', state: 'open' as const })}
            render={(q, s) => (
              <div className="grid2">
                <Text label="Question to decide" value={q.q} onChange={t => s({ q: t })} />
                <Text label="Impact" value={q.impact} onChange={t => s({ impact: t })} />
                <Text
                  label="Decision made"
                  hint="closes the question"
                  value={q.decision}
                  onChange={t => s({ decision: t, state: t ? 'answered' : q.state })}
                />
                <label className="field">
                  State
                  <select value={q.state} onChange={e => s({ state: e.target.value as 'open' | 'answered' })}>
                    <option value="open">Open</option>
                    <option value="answered">Answered</option>
                  </select>
                </label>
              </div>
            )}
          />
          <Lines label="External dependencies" value={v.external!} onChange={x => set({ external: x })} />
          <label className="field">
            Legal readiness
            <select
              value={v.legal!.state}
              onChange={e => set({ legal: { ...v.legal!, state: e.target.value as Concept['legal']['state'] } })}
            >
              {Object.entries(LEGAL).map(([x, l]) => (
                <option key={x} value={x}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <Text
            area
            label="Legal context"
            value={v.legal!.notes}
            onChange={t => set({ legal: { ...v.legal!, notes: t } })}
          />
        </>
      )}
    </EditForm>
  );
}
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

function OnePager({ k }: { k: Concept }) {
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
async function showVersions(k: Concept) {
  const vs = await api.req<(Concept & { rev: number })[]>('GET', `/api/versions/concepts/${k.id}`);
  await openModal(
    close => (
      <div>
        <h3>Earlier versions of “{k.title}”</h3>
        <p className="hint">Restoring creates a new version; nothing is lost.</p>
        <ul className="trash">
          {vs.map(v => (
            <li key={v.rev}>
              <b>v{v.rev}</b>{' '}
              <span className="hint">
                {new Date(v.updatedAt).toLocaleString('en-GB')} · {v.updatedBy} · {v.status}
              </span>
              {api.canWrite && (
                <button
                  type="button"
                  className="btn sm"
                  onClick={async () => {
                    const r = await write(() => api.req('POST', `/api/versions/concepts/${k.id}/${v.rev}/restore`));
                    if (r) {
                      await api.poll();
                      toast(`Version ${v.rev} restored.`);
                      close();
                    }
                  }}
                >
                  Restore
                </button>
              )}
            </li>
          ))}
          {!vs.length && <li className="hint">No earlier version.</li>}
        </ul>
        <div className="acts">
          <button className="btn pri" onClick={() => close()}>
            Close
          </button>
        </div>
      </div>
    ),
    true,
  );
}
/** everything that points at a concept and has to let go of it when the concept is deleted */
function conceptLinks(k: Concept) {
  const cards = [...api.data.cards.values()];
  const g = api.data.graph.get('main');
  return {
    cs: cards.filter(c => c.concepts.includes(k.id)),
    ds: [...api.data.decisions.values()].filter(d => d.concepts.includes(k.id)),
    ms: cards.filter(c => c.pair?.type === 'concept' && c.pair.id === k.id),
    g,
    nodes: g ? g.nodes.filter(n => n.ref?.type === 'concept' && n.ref.id === k.id) : [],
  };
}
type Links = ReturnType<typeof conceptLinks>;

/** one batch that detaches items, decisions, paired moments and map nodes from the concept */
function detachOps(k: Concept, { cs, ds, ms, g, nodes }: Links, delCards: boolean) {
  const reason = `Concept “${k.title}” deleted`;
  const ops: { col: Collection; id: string; set: Record<string, unknown>; reason: string }[] = [
    ...(delCards ? [] : cs).map(c => ({
      col: 'cards' as const,
      id: c.id,
      set: { concepts: c.concepts.filter(x => x !== k.id) },
      reason,
    })),
    ...ds.map(d => ({
      col: 'decisions' as const,
      id: d.id,
      set: { concepts: d.concepts.filter(x => x !== k.id) },
      reason,
    })),
    ...ms.map(m => ({ col: 'cards' as const, id: m.id, set: { pair: null }, reason })),
  ];
  if (g && nodes.length)
    ops.push({
      col: 'graph',
      id: 'main',
      set: {
        nodes: g.nodes.filter(n => !nodes.includes(n)),
        edges: g.edges.filter(e => !nodes.some(n => n.id === e.a || n.id === e.b)),
      },
      reason,
    });
  return ops;
}

/** deletes a concept after showing what it is linked to; everything goes to the trash */
async function deleteConcept(k: Concept) {
  const links = conceptLinks(k);
  const r = await openModal<{ delCards: boolean; reason: string }>(close => (
    <DeleteConceptForm k={k} links={links} onDone={close} />
  ));
  if (!r) return;
  const ok = await write(async () => {
    const ops = detachOps(k, links, r.delCards);
    if (ops.length) await api.batch(ops);
    if (r.delCards) for (const c of links.cs) await api.remove('cards', c.id, `Concept “${k.title}” deleted`);
    await api.remove('concepts', k.id, r.reason);
    return true;
  }, 'deleting');
  if (ok) {
    location.hash = '#/concepts';
    toast('Moved to the trash.');
  }
}
function DeleteConceptForm({
  k,
  links: { cs, ds, ms, nodes },
  onDone: close,
}: {
  k: Concept;
  links: Links;
  onDone: (v?: { delCards: boolean; reason: string }) => void;
}) {
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        close({ delCards: f.get('dc') === 'on', reason: String(f.get('r')).trim() });
      }}
    >
      <h3>Delete “{k.title}”?</h3>
      <p>The concept goes to the trash and can be restored. What happens with the linked items:</p>
      <ul>
        <li>
          {cs.length} roadmap item(s): detached (stay on the roadmap)
          {cs.length > 0 && (
            <label className="chk">
              <input type="checkbox" name="dc" /> delete them too (to the trash)
            </label>
          )}
        </li>
        <li>{ds.length} decision(s): detached</li>
        <li>{ms.length} marketable moment(s) paired with it: unpaired</li>
        <li>{nodes.length} node(s) on the dependency map: removed</li>
      </ul>
      <label className="field">
        Reason
        <textarea name="r" required rows={2} />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button className="btn danger">Delete</button>
      </div>
    </form>
  );
}
export { newCapability };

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
function DecisionPoints({ state }: { state: DepsViewState }) {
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
function DepsDetails({ state }: { state: DepsViewState }) {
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

/** deliverables in order, with their computed periods */
function ScheduleFlow({ state }: { state: ScheduleViewState }) {
  const { k, a, ro } = state;
  return (
    <div className="flowd">
      {k.deliverables.map((d, i) => {
        const p = deliverablePeriod(a.data.cards.values(), d.id, d.plannedQ);
        return (
          <article key={d.id} className={`deliv t-${d.type || 'none'}`}>
            <span className="kick">
              {p.from ? (p.from === p.to ? qLabel(p.from) : `${qLabel(p.from)} – ${qLabel(p.to!)}`) : 'no period'}
              {p.planned && p.from ? ' · planned' : ''}
            </span>
            <h4>
              {i + 1}. {d.name}
            </h4>
            {d.type && <span className="tag">{DTYPE[d.type]}</span>}
            <p>{d.content}</p>
            <p className="hint">
              Done when: {d.exit || <span className="missing">to clarify</span>}
              {d.deps ? ` · depends on: ${d.deps}` : ''}
            </p>
            <ul className="dcaps">
              {p.cards.map(c => (
                <li key={c.id}>
                  <button type="button" className="linkish" onClick={() => openCard(c.id)}>
                    {c.title}
                  </button>{' '}
                  <span className="hint">{qLabel(c.q)}</span>
                </li>
              ))}
            </ul>
            {!ro && (
              <div className="vrow">
                <button type="button" className="btn sm" onClick={() => bindCaps(k, d)}>
                  Capabilities…
                </button>
                <button
                  type="button"
                  className="btn sm"
                  disabled={!p.cards.length}
                  onClick={() => shiftDeliverable(k, d)}
                >
                  Shift…
                </button>
                <button type="button" className="btn sm ghost" onClick={() => newCapability(k, d.id)}>
                  + New capability
                </button>
              </div>
            )}
          </article>
        );
      })}
      {!k.deliverables.length && <p className="missing">No deliverable yet. Add them with Edit.</p>}
    </div>
  );
}

/** the concept’s roadmap items */
function ScheduleItems({ state }: { state: ScheduleViewState }) {
  const { cs, qs, lanes } = state;
  return (
    <P t="The concept’s capabilities on the roadmap">
      {cs.length ? (
        <div className="tw">
          <table className="tbl mini">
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
                  <th>{l.name}</th>
                  {qs.map(q => (
                    <td key={q}>
                      {cs
                        .filter(c => c.q === q && c.lanes[0] === l.id)
                        .map(c => (
                          <button
                            key={c.id}
                            type="button"
                            className={`chip s-${c.status}`}
                            onClick={() => openCard(c.id)}
                          >
                            {c.title}
                          </button>
                        ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="missing">No roadmap item yet.</p>
      )}
    </P>
  );
}

/** one group of concept cards */
function ConceptGroup({ state, g, cs }: { state: ConceptListState; g: string; cs: Concept[] }) {
  const { a, by, list, swap } = state;
  return (
    <section key={g} className="cgroup">
      <h2>
        {g} <span className="hint">{cs.length}</span>
      </h2>
      <div className="clist">
        {cs.map(k => {
          const cs2 = cardsOf(k.id);
          const i = list.indexOf(k);
          return (
            <article key={k.id} className="ccard">
              <div className="vrow">
                <span className={`cst s-${k.status}`}>{k.status}</span>
                {by === 'priority' && a.canWrite && (
                  <span className="prio">
                    <span className="hint">#{i + 1}</span>
                    <button
                      type="button"
                      className="ib"
                      aria-label="Higher priority"
                      disabled={!i}
                      onClick={() => swap(i, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="ib"
                      aria-label="Lower priority"
                      disabled={i === list.length - 1}
                      onClick={() => swap(i, 1)}
                    >
                      ↓
                    </button>
                  </span>
                )}
              </div>
              <h3>
                <a href={conceptLink(k.id)}>{k.title}</a>
              </h3>
              <p>{k.summary.pill || <span className="hint">No summary yet.</span>}</p>
              <p className="hint">
                {cs2.length} roadmap item(s)
                {cs2.length
                  ? ` · ${STATUS.filter(s => cs2.some(c => c.status === s.id))
                      .map(s => `${cs2.filter(c => c.status === s.id).length} ${s.label.toLowerCase()}`)
                      .join(', ')}`
                  : ''}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

/** items that move with the shift and other deliverables affected */
function ShiftImpact({ state }: { state: ShiftFormState }) {
  const { sh, others, pick, setPick } = state;
  return (
    <>
      {sh.length > 0 && (
        <>
          <h4>Dependent items</h4>
          <ul className="impact">
            {sh.map(s => (
              <li key={s.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={pick.includes(s.id)}
                    onChange={e => setPick(e.target.checked ? [...pick, s.id] : pick.filter(x => x !== s.id))}
                  />{' '}
                  {s.title} {qLabel(s.from)} → {qLabel(s.to)} <span className="hint">— {s.reason}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
      {others.length > 0 && (
        <>
          <h4>Other deliverables whose period changes</h4>
          <ul>
            {others.map(o => (
              <li key={o.x.id}>
                {o.c.title}: {o.x.name}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/** what the concept still misses, as a list */
function showToClarify(clar: string[]) {
  return openModal(close => (
    <div>
      <h3>To clarify ({clar.length})</h3>
      <ul>
        {clar.map(x => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      {!clar.length && <p>Nothing missing.</p>}
      <div className="acts">
        <button className="btn pri" onClick={() => close()}>
          Close
        </button>
      </div>
    </div>
  ));
}

function copyPageLink() {
  navigator.clipboard?.writeText(location.href).then(
    () => toast('Link copied.'),
    () => toast(location.href),
  );
}
