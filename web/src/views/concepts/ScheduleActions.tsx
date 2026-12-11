import { useEffect, useState } from 'react';
import {
  deliverablePeriod,
  impactOf,
  qAdd,
  qIdx,
  qLabel,
  qNow,
  type Card,
  type Concept,
  type Deliverable,
} from '@vantage/shared';
import { api } from '../../api';
import { openModal, toast, write } from '../../ui';
import { openCard } from '../CardDrawer';

export async function bindCaps(k: Concept, d: Deliverable) {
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

export async function shiftDeliverable(k: Concept, d: Deliverable) {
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

export async function newCapability(k: Concept, delivId?: string) {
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
