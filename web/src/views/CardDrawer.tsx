import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  STATUS,
  isQ,
  lateDeps,
  qAdd,
  qIdx,
  qLabel,
  qNow,
  type Card,
  type Lane,
  type LogEntry,
  type Strategy,
} from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { confirmLeave, openModal, setDirty, toast, write } from '../ui';
import { ReasonForm, moveCard } from './Roadmap';
import { AiFieldBtn, AiMarks, CardAi } from './CardAi';
import { AgentSpecBtn, OffStrategy } from './CardExtras';
import { ExtForCard } from './ExternalDeps';
import { JiraConflicts } from './JiraConflicts';

/* drawer state: which card is open */
let openId: string | null = null;
let focusTitle = false;
const ls = new Set<() => void>();
let v = 0;
/** highlights the open item wherever it is shown, and lets the page make room for the drawer */
function markOpen(id: string | null) {
  let st = document.getElementById('open-card-style');
  if (!st) {
    st = document.createElement('style');
    st.id = 'open-card-style';
    document.head.appendChild(st);
  }
  st.textContent = id ? `.card[data-id="${CSS.escape(id)}"]{outline:2px solid var(--fg);outline-offset:2px}` : '';
  document.body.classList.toggle('drawer-open', !!id);
}
export function openCard(id: string | null, edit = false) {
  if (openId && id !== openId && !confirmLeave()) return;
  openId = id;
  focusTitle = edit;
  markOpen(id);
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

const lines = (s: string) =>
  s
    .split('\n')
    .map(x => x.trim())
    .filter(Boolean);
/** a text field saved on blur; while typing it marks the page dirty */
function Field({
  id,
  label,
  value,
  onSave,
  area,
  list,
  ro,
  hint,
  ai,
}: {
  id: string;
  label: string;
  value: string | string[];
  onSave: (v: string | string[]) => void;
  area?: boolean;
  list?: boolean;
  ro?: boolean;
  hint?: string;
  ai?: React.ReactNode;
}) {
  const init = Array.isArray(value) ? value.join('\n') : value;
  const [t, setT] = useState(init);
  useEffect(() => {
    setT(init);
    setDirty(id, false);
  }, [init, id]);
  const save = () => {
    setDirty(id, false);
    if (t !== init) onSave(list ? lines(t) : t.trim());
  };
  const common = {
    id,
    value: t,
    readOnly: ro,
    onChange: (e: { target: { value: string } }) => {
      setT(e.target.value);
      setDirty(id, e.target.value !== init);
    },
    onBlur: save,
  };
  return (
    <label className="field" htmlFor={id}>
      <span className="flab">
        {label}
        {hint && <span className="hint"> {hint}</span>}
        {ai}
      </span>
      {area || list ? (
        <textarea rows={list ? Math.max(3, t.split('\n').length + 1) : 3} {...common} />
      ) : (
        <input
          {...common}
          onKeyDown={e => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      )}
    </label>
  );
}

export function CardDrawer() {
  const id = useOpen();
  const a = useApi();
  const c = id ? a.data.cards.get(id) : undefined;
  useEffect(() => {
    if (!id) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal')) openCard(null);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [id]);
  useEffect(() => {
    if (c && focusTitle) {
      focusTitle = false;
      setTimeout(() => (document.getElementById('cd-title') as HTMLInputElement | null)?.select(), 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- focus once per opened item
  }, [c?.id]);
  if (!id) return null;
  if (!c)
    return (
      <aside className="drawer" aria-label="Item">
        <button type="button" className="x" onClick={() => openCard(null)} aria-label="Close">
          ✕
        </button>
        <p className="hint">This item was deleted.</p>
      </aside>
    );
  return <CardPanel key={c.id} c={c} />;
}

/** the drawer content for one item; remounted per item, so its local state starts fresh */
function CardPanel({ c }: { c: Card }) {
  const a = useApi();
  const [log, setLog] = useState<LogEntry[] | null>(null);
  const ro = !a.canWrite,
    cards = a.data.cards,
    strat = a.data.strategy.get('main');
  const save = (set: Partial<Card>, reason?: string) => write(f => api.patch<Card>('cards', c.id, set, reason, f));
  const spec = (k: keyof Card['spec']) => (val: string | string[]) => save({ spec: { ...c.spec, [k]: val } });
  const legal = (k: keyof Card['legal']) => (val: string | string[]) =>
    save({ legal: { ...c.legal, [k]: val as string } });
  const quarters = quarterOptions(cards);
  const dependents = [...cards.values()].filter(x => x.prereqs.includes(c.id));
  const late = lateDeps(cards, c);
  const moment = c.kind === 'moment';
  const lanes = [...a.data.lanes.values()].sort((x, y) => x.order - y.order);
  const showLog = async () => setLog(await api.log({ recId: c.id }));

  return (
    <aside className="drawer" aria-labelledby="cd-title-h">
      <div className="dhead">
        <span className="kick">
          {moment ? 'Marketable moment' : c.kind === 'improvement' ? 'Service improvement' : 'Capability'}
        </span>
        <button type="button" className="x" onClick={() => openCard(null)} aria-label="Close">
          ✕
        </button>
      </div>
      <h2 id="cd-title-h" className="vh">
        {c.title}
      </h2>
      <DrawerJump id={c.id} />
      <Field id="cd-title" label="Title" value={c.title} ro={ro} onSave={val => save({ title: val as string })} />
      <div className="vrow">
        <CardAi c={c} />
        <span className="sp" />
        {c.jira?.key && (
          <span
            className="jkey"
            title={c.jira.syncedAt ? `Last export ${c.jira.syncedAt.slice(0, 16).replace('T', ' ')}` : undefined}
          >
            Jira {c.jira.key}
          </span>
        )}
        <AgentSpecBtn c={c} />
      </div>
      <AiMarks c={c} />
      <JiraConflicts only={c.id} />
      <PlanningRow c={c} ro={ro} save={save} quarters={quarters} moment={moment} />
      {c.status === 'blocked' && c.blockedReason && <p className="warnline">Blocked: {c.blockedReason}</p>}
      {moment ? (
        <>
          <MomentFields c={c} ro={ro} save={save} cards={cards} a={a} />
        </>
      ) : (
        <>
          <CapabilityFields c={c} ro={ro} strat={strat} save={save} lanes={lanes} a={a} />

          <SpecSection c={c} ro={ro} spec={spec} />
          <LegalSection c={c} ro={ro} save={save} legal={legal} />
          <DependencySection c={c} ro={ro} cards={cards} save={save} dependents={dependents} late={late} />
          <ExtForCard c={c} />
        </>
      )}
      <ReviewSection c={c} ro={ro} save={save} />
      {!ro && <CardActions c={c} moment={moment} dependents={dependents} />}
      <HistorySection log={log} showLog={showLog} />
      <p className="hint">
        Last change: {new Date(c.updatedAt).toLocaleString('en-GB')} · {c.updatedBy}
      </p>
    </aside>
  );
}

/** what the drawer sections share: the item, permissions and the save helpers */
type Section = {
  c: Card;
  ro: boolean;
  cards: Map<string, Card>;
  strat: Strategy | undefined;
  save: (set: Partial<Card>, reason?: string) => Promise<unknown>;
  spec: (k: keyof Card['spec']) => (val: string | string[]) => void;
  legal: (k: keyof Card['legal']) => (val: string | string[]) => void;
  quarters: string[];
  dependents: Card[];
  late: Card[];
  moment: boolean;
  lanes: Lane[];
  a: typeof api;
  log: LogEntry[] | null;
  setLog: (l: LogEntry[] | null) => void;
  showLog: () => void;
};

/** Capability specification */
function SpecSection({ c, ro, spec }: Pick<Section, 'c' | 'ro' | 'spec'>) {
  return (
    <section className="dsec">
      <h3>Capability specification</h3>
      <Field
        id="cd-goal"
        label="Goal"
        area
        value={c.spec.goal}
        ro={ro}
        onSave={spec('goal')}
        ai={<AiFieldBtn c={c} path="spec.goal" label="Goal" />}
      />
      <Field
        id="cd-why"
        label="Why are we doing this?"
        area
        value={c.spec.why}
        ro={ro}
        onSave={spec('why')}
        ai={<AiFieldBtn c={c} path="spec.why" label="Why are we doing this?" />}
      />
      <Field
        id="cd-who"
        label="Who is it for?"
        value={c.spec.who}
        ro={ro}
        onSave={spec('who')}
        ai={<AiFieldBtn c={c} path="spec.who" label="Who is it for?" />}
      />
      <Field
        id="cd-scope"
        label="Scope"
        hint="one item per line"
        list
        value={c.spec.scope}
        ro={ro}
        onSave={spec('scope')}
        ai={<AiFieldBtn c={c} path="spec.scope" label="Scope" />}
      />
      <Field
        id="cd-ac"
        label="Acceptance criteria"
        hint="one per line, testable"
        list
        value={c.spec.ac}
        ro={ro}
        onSave={spec('ac')}
        ai={<AiFieldBtn c={c} path="spec.ac" label="Acceptance criteria" />}
      />
      <Field
        id="cd-succ"
        label="Success criteria"
        hint="one per line"
        list
        value={c.spec.success}
        ro={ro}
        onSave={spec('success')}
        ai={<AiFieldBtn c={c} path="spec.success" label="Success criteria" />}
      />
      <Field
        id="cd-out2"
        label="Out of scope / to clarify"
        hint="one per line"
        list
        value={c.spec.out}
        ro={ro}
        onSave={spec('out')}
        ai={<AiFieldBtn c={c} path="spec.out" label="Out of scope / to clarify" />}
      />
      <Field id="cd-notes" label="Notes and links" area value={c.spec.notes} ro={ro} onSave={spec('notes')} />
    </section>
  );
}

/** Legal readiness */
function LegalSection({ c, ro, save, legal }: Pick<Section, 'c' | 'ro' | 'save' | 'legal'>) {
  return (
    <section className="dsec">
      <h3>Legal readiness</h3>
      <label className="field">
        Status
        <select
          value={c.legal.state}
          disabled={ro}
          onChange={e => save({ legal: { ...c.legal, state: e.target.value as Card['legal']['state'] } })}
        >
          <option value="">not rated</option>
          <option value="red">Red — blocking issue</option>
          <option value="yellow">Yellow — in progress, open questions</option>
          <option value="green">Green — fine for this stage</option>
        </select>
      </label>
      <Field
        id="cd-lch"
        label="Legislative changes needed"
        area
        value={c.legal.changes}
        ro={ro}
        onSave={legal('changes')}
      />
      <Field id="cd-lta" label="Remaining legal tasks" area value={c.legal.tasks} ro={ro} onSave={legal('tasks')} />
      <div className="row">
        <Field id="cd-low" label="Owner" value={c.legal.owner} ro={ro} onSave={legal('owner')} />
        <Field id="cd-ldu" label="Target date" value={c.legal.due} ro={ro} onSave={legal('due')} />
      </div>
      <Field id="cd-lnx" label="Next step" value={c.legal.next} ro={ro} onSave={legal('next')} />
    </section>
  );
}

/** Prerequisites and dependents */
function DependencySection({
  c,
  ro,
  cards,
  save,
  dependents,
  late,
}: Pick<Section, 'c' | 'ro' | 'cards' | 'save' | 'dependents' | 'late'>) {
  return (
    <section className="dsec">
      <h3>Dependencies</h3>
      {late.length > 0 && (
        <p className="warnline">
          ⚠ A prerequisite is planned in the same or a later quarter:{' '}
          {late.map(x => `${x.title} (${qLabel(x.q)})`).join(', ')}
        </p>
      )}
      <h4>Prerequisites</h4>
      <ul className="deps">
        {c.prereqs
          .map(p => cards.get(p))
          .filter((x): x is Card => !!x)
          .map(p => (
            <li key={p.id}>
              <button type="button" className="linkish" onClick={() => openCard(p.id)}>
                {p.title}
              </button>{' '}
              <span className="hint">{qLabel(p.q)}</span>
              {!ro && (
                <button
                  type="button"
                  className="ib"
                  aria-label={`Remove ${p.title}`}
                  onClick={() =>
                    save({ prereqs: c.prereqs.filter(x => x !== p.id) }, `Prerequisite removed: ${p.title}`)
                  }
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        {!c.prereqs.length && <li className="hint">None.</li>}
      </ul>
      {!ro && (
        <select
          aria-label="Add a prerequisite"
          value=""
          onChange={e =>
            e.target.value &&
            save({ prereqs: [...c.prereqs, e.target.value] }, `Prerequisite added: ${cards.get(e.target.value)?.title}`)
          }
        >
          <option value="">+ Add a prerequisite…</option>
          {[...cards.values()]
            .filter(x => x.id !== c.id && x.kind !== 'moment' && !c.prereqs.includes(x.id) && !x.prereqs.includes(c.id))
            .sort((x, y) => x.title.localeCompare(y.title))
            .map(x => (
              <option key={x.id} value={x.id}>
                {x.title} ({qLabel(x.q)})
              </option>
            ))}
        </select>
      )}
      <h4>Builds on this</h4>
      <ul className="deps">
        {dependents.map(d => (
          <li key={d.id}>
            <button type="button" className="linkish" onClick={() => openCard(d.id)}>
              {d.title}
            </button>{' '}
            <span className="hint">{qLabel(d.q)}</span>
          </li>
        ))}
        {!dependents.length && <li className="hint">None.</li>}
      </ul>
    </section>
  );
}

/** Review flag */
function ReviewSection({ c, ro, save }: Pick<Section, 'c' | 'ro' | 'save'>) {
  return (
    <section className="dsec">
      <h3>Review</h3>
      {c.review?.flagged ? (
        <p className="warnline">To review{c.review.reason ? `: ${c.review.reason}` : ''}</p>
      ) : c.review?.by ? (
        <p className="hint">
          Reviewed by {c.review.by}, {new Date(c.review.at || '').toLocaleDateString('en-GB')}
        </p>
      ) : (
        <p className="hint">Not flagged.</p>
      )}
      {!ro &&
        (c.review?.flagged ? (
          <button
            type="button"
            className="btn sm"
            onClick={() =>
              save({ review: { flagged: false, by: api.name, at: new Date().toISOString() } }, 'Reviewed, can stay')
            }
          >
            ✓ Reviewed, can stay
          </button>
        ) : (
          <button
            type="button"
            className="btn sm ghost"
            onClick={async () => {
              const r = await openModal<string>(close => <ReasonForm title="Flag for review" onDone={close} />);
              if (r) save({ review: { flagged: true, reason: r } }, r);
            }}
          >
            Flag for review
          </button>
        ))}
    </section>
  );
}

/** Change history of the item */
function HistorySection({ log, showLog }: Pick<Section, 'log' | 'showLog'>) {
  return (
    <section className="dsec">
      <h3>History</h3>
      {log ? (
        <ul className="hist">
          {log.map(e => (
            <li key={e.id}>
              <span className="hint">
                {new Date(e.at).toLocaleString('en-GB')} · {e.by}
              </span>{' '}
              {e.action}
              {e.changes ? `: ${e.changes.map(x => x.field).join(', ')}` : ''}
              {e.reason ? ` — ${e.reason}` : ''}
            </li>
          ))}
          {!log.length && <li className="hint">No entries.</li>}
        </ul>
      ) : (
        <button type="button" className="btn sm ghost" onClick={showLog}>
          Show history
        </button>
      )}
    </section>
  );
}

/** Quarter, status and strategic goal */
function PlanningRow({ c, ro, save, quarters, moment }: Pick<Section, 'c' | 'ro' | 'save' | 'quarters' | 'moment'>) {
  return (
    <div className="row">
      <label className="field">
        Quarter
        <select value={c.q} disabled={ro} onChange={e => moveCard(c, e.target.value, c.lanes)}>
          {quarters.map(q => (
            <option key={q} value={q}>
              {qLabel(q)}
            </option>
          ))}
        </select>
      </label>
      {!moment && (
        <label className="field">
          Status
          <select
            value={c.status}
            disabled={ro}
            onChange={async e => {
              const s = e.target.value as Card['status'];
              if (s === 'blocked') {
                const r = await openModal<string>(close => <ReasonForm title="Why is it blocked?" onDone={close} />);
                if (r) save({ status: s, blockedReason: r }, r);
              } else save({ status: s });
            }}
          >
            {STATUS.map(s => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/** Fields of a marketable moment */
function MomentFields({ c, ro, save, cards, a }: Pick<Section, 'c' | 'ro' | 'save' | 'cards' | 'a'>) {
  return (
    <>
      <Field
        id="cd-out"
        label="What do we achieve?"
        hint="one sentence"
        value={c.outcome || ''}
        ro={ro}
        onSave={val => save({ outcome: val as string })}
      />
      <label className="field">
        Moves together with
        <select
          value={c.pair ? `${c.pair.type}:${c.pair.id}` : ''}
          disabled={ro}
          onChange={e => {
            const [t, i] = e.target.value.split(':');
            save({ pair: i ? { type: t as 'card' | 'concept', id: i } : undefined });
          }}
        >
          <option value="">— nothing —</option>
          <optgroup label="Capabilities">
            {[...cards.values()]
              .filter(x => x.kind !== 'moment')
              .map(x => (
                <option key={x.id} value={`card:${x.id}`}>
                  {x.title}
                </option>
              ))}
          </optgroup>
          <optgroup label="Concepts">
            {[...a.data.concepts.values()].map(x => (
              <option key={x.id} value={`concept:${x.id}`}>
                {x.title}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
    </>
  );
}

/** Lanes, kind and delivery fields of a capability or improvement */
function CapabilityFields({
  c,
  ro,
  strat,
  save,
  lanes,
  a,
}: Pick<Section, 'c' | 'ro' | 'strat' | 'save' | 'lanes' | 'a'>) {
  return (
    <>
      <LanePicker c={c} ro={ro} save={save} lanes={lanes} />
      <div className="row">
        <label className="field">
          Strategic goal
          <select value={c.goal || ''} disabled={ro} onChange={e => save({ goal: e.target.value })}>
            <option value="">— off strategy —</option>
            {strat?.goals.map(g => (
              <option key={g.id} value={g.id}>
                {g.id} — {g.title}
              </option>
            ))}
          </select>
        </label>
        <OffStrategy c={c} />
        <label className="field">
          Concept
          <select
            value={c.concepts[0] || ''}
            disabled={ro}
            onChange={e =>
              save({
                concepts: e.target.value ? [e.target.value, ...c.concepts.filter(x => x !== e.target.value)] : [],
              })
            }
          >
            <option value="">— none —</option>
            {[...a.data.concepts.values()].map(k => (
              <option key={k.id} value={k.id}>
                {k.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {a.me.role === 'admin' && (
        <label className="chk">
          <input
            type="checkbox"
            checked={!!c.expedited}
            onChange={e =>
              save({ expedited: e.target.checked }, e.target.checked ? 'Marked expedited' : 'Expedited mark removed')
            }
          />{' '}
          Expedited (also shown in the Expedited lane)
        </label>
      )}
    </>
  );
}

/** quarters offered in the picker: from before the earliest planned item to well after the latest */
function quarterOptions(cards: Map<string, Card>) {
  const now = qNow();
  const qs = [...cards.values()].map(x => x.q).filter(isQ);
  const lo = qs.reduce((m, x) => (qIdx(x) < qIdx(m) ? x : m), now),
    hi = qs.reduce((m, x) => (qIdx(x) > qIdx(m) ? x : m), qAdd(now, 7));
  const out = [];
  for (let i = qIdx(lo) - 1; i <= qIdx(hi) + 4; i++) out.push(qAdd('00Q1', i));
  return out;
}

/** a copy of the item in the backlog, opened right away */
async function copyCard(c: Card) {
  const {
    id: _i,
    rev: _r,
    createdAt: _a,
    createdBy: _b,
    updatedAt: _c,
    updatedBy: _d,
    jira: _j,
    review: _rv,
    ...rest
  } = c;
  const r = await write(() =>
    api.create<Card>('cards', { ...rest, title: `${c.title} (copy)`, status: 'backlog' }, `Copy of “${c.title}”`),
  );
  if (r) {
    toast('Copy created.');
    openCard(r.id, true);
  }
}

/** moves the item to the trash after a reason; dependents lose it as a prerequisite */
async function deleteCard(c: Card, dependents: Card[]) {
  const reason = await openModal<string>(close => (
    <ReasonForm
      title={`Delete “${c.title}”?`}
      hint={`It goes to the trash and can be restored. ${dependents.length ? `${dependents.length} item(s) depend on it; the dependency is removed from them.` : ''}`}
      onDone={close}
    />
  ));
  if (!reason) return;
  const ok = await write(async () => {
    /* one transaction: the dependents lose the link and the item goes to the trash together */
    await api.batch([
      ...dependents.map(d => ({
        col: 'cards' as const,
        id: d.id,
        set: { prereqs: d.prereqs.filter(p => p !== c.id) },
        reason: `Prerequisite “${c.title}” deleted`,
      })),
      { op: 'delete' as const, col: 'cards' as const, id: c.id, reason },
    ]);
    return true;
  });
  if (ok) {
    openCard(null);
    toast('Moved to the trash.');
  }
}

/** turns a capability into a marketable moment */
async function convertToMoment(c: Card) {
  const ok = await write(f =>
    api.patch<Card>(
      'cards',
      c.id,
      { kind: 'moment', outcome: c.spec.goal || '', lanes: [] },
      'Converted into a marketable moment',
      f,
    ),
  );
  if (ok) toast('Now a marketable moment.');
}

/** copy, convert and delete */
function CardActions({ c, moment, dependents }: { c: Card; moment: boolean; dependents: Card[] }) {
  return (
    <div className="dacts">
      {!moment && (
        <button type="button" className="btn sm" onClick={() => copyCard(c)}>
          Copy
        </button>
      )}
      {!moment && (
        <button type="button" className="btn sm" onClick={() => convertToMoment(c)}>
          Convert to marketable moment
        </button>
      )}
      <button type="button" className="btn sm danger" onClick={() => deleteCard(c, dependents)}>
        Delete
      </button>
    </div>
  );
}

/** the lanes the item runs in */
function LanePicker({ c, ro, save, lanes }: Pick<Section, 'c' | 'ro' | 'save' | 'lanes'>) {
  return (
    <fieldset className="field">
      <legend>
        Lanes <span className="hint">the first is the primary; one card, shown in each lane</span>
      </legend>
      <div className="checks">
        {lanes.map(l => (
          <label key={l.id}>
            <input
              type="checkbox"
              disabled={ro}
              checked={c.lanes.includes(l.id)}
              onChange={e => save({ lanes: e.target.checked ? [...c.lanes, l.id] : c.lanes.filter(x => x !== l.id) })}
            />{' '}
            {l.name}
            {c.lanes[0] === l.id ? ' (primary)' : ''}
            {c.lanes.includes(l.id) && c.lanes[0] !== l.id && !ro ? (
              <button
                type="button"
                className="linkish"
                onClick={e => {
                  e.preventDefault();
                  save({ lanes: [l.id, ...c.lanes.filter(x => x !== l.id)] });
                }}
              >
                {' '}
                make primary
              </button>
            ) : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** quick jumps to the drawer's sections, so a long item does not need scrolling */
function DrawerJump({ id }: { id: string }) {
  const [heads, setHeads] = useState<string[]>([]);
  useEffect(() => {
    setHeads([...document.querySelectorAll('.drawer .dsec > h3')].map(h => h.textContent || ''));
  }, [id]);
  if (heads.length < 2) return null;
  const go = (i: number) =>
    document.querySelectorAll('.drawer .dsec > h3')[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <nav className="djump" aria-label="Sections of this item">
      {heads.map((h, i) => (
        <button key={h} type="button" onClick={() => go(i)}>
          {h}
        </button>
      ))}
    </nav>
  );
}
