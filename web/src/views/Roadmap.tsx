import { useMemo, useState, type DragEvent } from 'react';
import {
  STATUS,
  impactOf,
  isQ,
  lateDeps,
  qAdd,
  qIdx,
  qLabel,
  qNow,
  qRange,
  type Card,
  type CardStatus,
  type Quarter,
  type Shift,
} from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { openModal, toast, write } from '../ui';
import { openCard } from './CardDrawer';
import { DiscoveryView, StrategicView, TimelineView } from './RoadmapViews';
import { Tabs } from '../components/kit';
import { ExtBadge } from './ExternalDeps';
type RV = 'delivery' | 'strategic' | 'discovery' | 'timeline';

const HKEY = 'vantage-horizon';
const readH = (): number => {
  try {
    return Number(localStorage.getItem(HKEY)) || 0;
  } catch {
    return 0;
  }
};
const newCardData = (kind: Card['kind'], q: Quarter, lanes: string[]): Partial<Card> => ({
  kind,
  title:
    kind === 'moment' ? 'New marketable moment' : kind === 'improvement' ? 'New service improvement' : 'New capability',
  q,
  lanes,
  status: 'backlog',
  concepts: [],
  deliverables: [],
  prereqs: [],
  spec: { goal: '', why: '', who: '', scope: [], ac: [], success: [], out: [], notes: '' },
  legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' },
});

/** state and actions of Roadmap */
function useRoadmapState() {
  const a = useApi();
  const cards = a.data.cards;
  const [q, setQ] = useState('');
  const [st, setSt] = useState<CardStatus | 'moment' | ''>('');
  const [extra, setExtra] = useState(readH);
  const [momOpen, setMomOpen] = useState(true);
  const [rv, setRv] = useState<RV>('delivery');
  const lanes = [...a.data.lanes.values()].sort((x, y) => x.order - y.order);
  const now = qNow();
  const quarters = useMemo(() => quarterSpan(cards, extra, now), [cards, extra, now]);
  const match = (c: Card) =>
    (!q ||
      [c.title, c.spec.goal, ...c.concepts.map(k => a.data.concepts.get(k)?.title || '')]
        .join(' ')
        .toLowerCase()
        .includes(q.toLowerCase())) &&
    (!st || (st === 'moment' ? c.kind === 'moment' : c.kind !== 'moment' && c.status === st));
  const all = [...cards.values()];
  const caps = all.filter(c => c.kind !== 'moment');
  const counts = STATUS.map(s => ({ ...s, n: caps.filter(c => c.status === s.id).length }));
  const setH = (n: number) => {
    setExtra(n);
    try {
      localStorage.setItem(HKEY, String(n));
    } catch {
      /* ignore */
    }
  };
  const lastHalfEmpty = extra > 0 && !caps.concat(all).some(c => quarters.slice(-2).includes(c.q));

  const expedited = caps.filter(c => c.expedited && match(c));
  return {
    a,
    q,
    setQ,
    st,
    setSt,
    extra,
    momOpen,
    setMomOpen,
    rv,
    setRv,
    lanes,
    now,
    quarters,
    match,
    all,
    caps,
    counts,
    setH,
    lastHalfEmpty,
    expedited,
  };
}
type RoadmapState = ReturnType<typeof useRoadmapState>;

/** the quarters shown: from the earliest planned one to the latest (at least a year ahead), in whole half-years, plus extra half-years */
function quarterSpan(cards: Map<string, Card>, extra: number, now: Quarter) {
  const qs = [...cards.values()].map(c => c.q).filter(isQ);
  const max = qs.reduce((m, x) => (qIdx(x) > qIdx(m) ? x : m), qAdd(now, 3));
  const minQ = qs.reduce((m, x) => (qIdx(x) < qIdx(m) ? x : m), now);
  const end = qAdd(max, (qIdx(max) - qIdx(minQ) + 1) % 2 ? 1 : 0);
  return qRange(minQ, qAdd(end, extra * 2));
}

/** a card dropped on a cell: another lane in the same quarter, or a move to another quarter with reason and impact */
async function dropOnCell(e: DragEvent, lane: string | null, toQ: Quarter, quarters: Quarter[]) {
  e.preventDefault();
  (e.currentTarget as HTMLElement).classList.remove('over');
  const id = e.dataTransfer.getData('text/vantage-card'),
    from = e.dataTransfer.getData('text/vantage-lane');
  const c = api.data.cards.get(id);
  if (!c) return;
  const lanesNext =
    lane && from && lane !== from && c.kind !== 'moment'
      ? [...new Set(c.lanes.map(l => (l === from ? lane : l)))]
      : c.lanes;
  if (toQ === c.q) {
    if (lanesNext !== c.lanes)
      await write(f =>
        api.patch<Card>('cards', id, { lanes: lanesNext }, `Moved to ${api.data.lanes.get(lane!)?.name}`, f),
      );
    return;
  }
  await moveCard(c, toQ, lanesNext, [quarters[0], quarters[quarters.length - 1]]);
}

async function addCard(kind: Card['kind'], qq: Quarter, lane: string | null) {
  const r = await write(() => api.create<Card>('cards', newCardData(kind, qq, lane ? [lane] : [])));
  if (r) openCard(r.id, true);
}

/** one cell of the grid: a lane in a quarter, a drop target with an add button */
function Cell({
  lane,
  qq,
  list,
  kind,
  quarters,
}: {
  lane: string | null;
  qq: Quarter;
  list: Card[];
  kind: Card['kind'];
  quarters: Quarter[];
}) {
  const a = useApi();
  return (
    <div
      className={`cell${qq === qNow() ? ' now' : ''}`}
      onDragOver={e => {
        if (a.canWrite) {
          e.preventDefault();
          e.currentTarget.classList.add('over');
        }
      }}
      onDragLeave={e => e.currentTarget.classList.remove('over')}
      onDrop={e => dropOnCell(e, lane, qq, quarters)}
    >
      {list.map(c => (
        <CardTile key={c.id} c={c} lane={lane} />
      ))}
      {a.canWrite && (
        <button
          type="button"
          className="add"
          aria-label={`Add ${kind === 'moment' ? 'a marketable moment' : 'a capability'} in ${qLabel(qq)}`}
          onClick={() => addCard(kind, qq, lane)}
        >
          +
        </button>
      )}
    </div>
  );
}

export function Roadmap() {
  const s = useRoadmapState();
  const { a, rv } = s;
  return (
    <section className="view roadmap" aria-labelledby="rm-h">
      <RoadmapHeader s={s} />
      {rv === 'strategic' && <StrategicView />}
      {rv === 'discovery' && <DiscoveryView />}
      {rv === 'timeline' && <TimelineView />}
      <DeliveryGrid s={s} />
      {a.offline && (
        <p className="offline" role="status">
          Connection lost — changes by others are not coming in. Retrying…
        </p>
      )}
    </section>
  );
}
function Lane({
  l,
  quarters,
  list,
}: {
  l: { id: string; name: string; hint: string };
  quarters: Quarter[];
  list: Card[];
}) {
  return (
    <>
      <div className="lh">
        <b>{l.name}</b>
        <span>{l.hint}</span>
      </div>
      {quarters.map(qq => (
        <Cell
          key={qq}
          quarters={quarters}
          lane={l.id}
          qq={qq}
          kind="capability"
          list={list.filter(c => c.q === qq).sort((x, y) => (x.order ?? 0) - (y.order ?? 0))}
        />
      ))}
    </>
  );
}
const stLabel = (s: CardStatus) => STATUS.find(x => x.id === s)?.label || s;
function CardTile({ c, lane }: { c: Card; lane: string | null }) {
  const a = useApi();
  return (
    <article
      className={`card k-${c.kind} s-${c.status}`}
      data-id={c.id}
      draggable={a.canWrite}
      onDragStart={e => {
        e.dataTransfer.setData('text/vantage-card', c.id);
        e.dataTransfer.setData('text/vantage-lane', lane || '');
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <button type="button" className="ct" onClick={() => openCard(c.id)}>
        {c.kind === 'moment' && (
          <span className="dia" aria-hidden="true">
            ◆{' '}
          </span>
        )}
        {c.title}
      </button>
      <CardMeta c={c} />
    </article>
  );
}
/** the small facts under a card title: status, goal, concept, lanes, prerequisites, warnings */
function CardMeta({ c }: { c: Card }) {
  const a = useApi();
  const late = c.kind !== 'moment' ? lateDeps(a.data.cards, c) : [];
  const goal = c.goal && a.data.strategy.get('main')?.goals.find(g => g.id === c.goal);
  const pair = pairTitle(c);
  return (
    <div className="cmeta">
      {c.kind !== 'moment' && <StatusChip c={c} />}
      <ExtBadge c={c} />
      {goal && (
        <span className="gchip" title={goal.title}>
          {goal.id}
        </span>
      )}
      {c.concepts.slice(0, 1).map(k => (
        <span key={k} className="tag">
          {a.data.concepts.get(k)?.title}
        </span>
      ))}
      {c.lanes.length > 1 && (
        <span className="tag" title={c.lanes.map(id => a.data.lanes.get(id)?.name).join(', ')}>
          {c.lanes.length} lanes
        </span>
      )}
      {c.prereqs.length > 0 && (
        <span className="tag" title="Prerequisites">
          ⛓ {c.prereqs.length}
        </span>
      )}
      {pair && <span className="tag">with {pair}</span>}
      {late.length > 0 && (
        <span className="warn" title={`Planned no earlier than: ${late.map(x => x.title).join(', ')}`}>
          ⚠ prerequisite later
        </span>
      )}
      {c.review?.flagged && <span className="warn">to review</span>}
      {c.status === 'blocked' && c.blockedReason && (
        <span className="warn" title={c.blockedReason}>
          blocked
        </span>
      )}
    </div>
  );
}
const pairTitle = (c: Card) =>
  !c.pair
    ? ''
    : c.pair.type === 'card'
      ? api.data.cards.get(c.pair.id)?.title
      : api.data.concepts.get(c.pair.id)?.title;
function StatusChip({ c }: { c: Card }) {
  const a = useApi();
  const [open, setOpen] = useState(false);
  const set = async (s: CardStatus) => {
    setOpen(false);
    let blockedReason: string | undefined;
    if (s === 'blocked') {
      blockedReason = await openModal<string>(close => <ReasonForm title="Why is it blocked?" onDone={close} />);
      if (!blockedReason) return;
    }
    await write(f =>
      api.patch<Card>(
        'cards',
        c.id,
        s === 'blocked' ? { status: s, blockedReason } : { status: s },
        s === 'blocked' ? blockedReason : undefined,
        f,
      ),
    );
  };
  return (
    <span className="stw">
      <button
        type="button"
        className={`st s-${c.status}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!a.canWrite}
        onClick={() => setOpen(!open)}
      >
        {stLabel(c.status)}
      </button>
      {open && (
        <span className="stmenu" role="menu">
          {STATUS.map(s => (
            <button type="button" role="menuitem" key={s.id} onClick={() => set(s.id)}>
              {s.label}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
export function ReasonForm({ title, hint, onDone }: { title: string; hint?: string; onDone: (v?: string) => void }) {
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        const v = String(new FormData(e.currentTarget).get('r') || '').trim();
        if (v) onDone(v);
      }}
    >
      <h3>{title}</h3>
      {hint && <p className="hint">{hint}</p>}
      <label className="field">
        Reason
        <textarea name="r" rows={3} autoFocus required />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancel
        </button>
        <button className="btn pri">Save</button>
      </div>
    </form>
  );
}

/** quarter change: reason is required; the impact analysis lists dependents and paired moments, each selectable */
export async function moveCard(c: Card, to: Quarter, lanes: string[], horizon?: [Quarter, Quarter]) {
  const shifts = impactOf(api.data.cards, [{ id: c.id, to }], horizon);
  const r = await openModal<{ reason: string; pick: string[] }>(
    close => <MoveForm c={c} to={to} shifts={shifts} onDone={close} />,
    true,
  );
  if (!r) return;
  const ops = [
    {
      col: 'cards' as const,
      id: c.id,
      set: lanes !== c.lanes ? { q: to, lanes } : { q: to },
      reason: r.reason,
      action: 'move' as const,
    },
  ].concat(
    shifts
      .filter(s => r.pick.includes(s.id))
      .map(s => ({
        col: 'cards' as const,
        id: s.id,
        set: { q: s.to },
        reason: `${r.reason} (${s.reason})`,
        action: 'move' as const,
      })),
  );
  const ok = await write(() => api.batch(ops), 'moving');
  if (ok) toast(`Moved to ${qLabel(to)}${ops.length > 1 ? ` with ${ops.length - 1} dependent item(s)` : ''}.`);
}
function MoveForm({
  c,
  to,
  shifts,
  onDone,
}: {
  c: Card;
  to: Quarter;
  shifts: Shift[];
  onDone: (v?: { reason: string; pick: string[] }) => void;
}) {
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const reason = String(fd.get('r') || '').trim();
        if (!reason) return;
        onDone({ reason, pick: fd.getAll('pick').map(String) });
      }}
    >
      <h3>Move “{c.title}”</h3>
      <p>
        {qLabel(c.q)} → <b>{qLabel(to)}</b>
      </p>
      {shifts.length ? (
        <>
          <h4>Impact</h4>
          <p className="hint">
            These items depend on it or move with it. Pick the ones to move as well; the rest stay and get a warning.
          </p>
          <ul className="impact">
            {shifts.map(s => (
              <li key={s.id} style={{ paddingLeft: (s.depth - 1) * 16 }}>
                <label>
                  <input
                    type="checkbox"
                    name="pick"
                    value={s.id}
                    defaultChecked={s.kind === 'paired' || s.depth === 1}
                  />{' '}
                  <b>{s.title}</b> {qLabel(s.from)} → {qLabel(s.to)} <span className="hint">— {s.reason}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="hint">No other item is affected.</p>
      )}
      <label className="field">
        Reason (goes into the log)
        <textarea name="r" rows={2} autoFocus required />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancel
        </button>
        <button className="btn pri">Move</button>
      </div>
    </form>
  );
}

/** view switch, filters and actions above the roadmap */
function RoadmapHeader({ s }: { s: RoadmapState }) {
  const { q, setQ, st, setSt, extra, rv, setRv, all, caps, counts, setH, lastHalfEmpty } = s;
  return (
    <header className="vhead">
      <h1 id="rm-h">Roadmap</h1>
      <Tabs<RV>
        tabs={[
          ['delivery', 'Delivery'],
          ['strategic', 'Strategic'],
          ['discovery', 'Discovery'],
          ['timeline', 'Service timeline'],
        ]}
        cur={rv}
        onPick={setRv}
        label="Roadmap views"
      />
      <div className="stats" role="group" aria-label="Filter by status">
        <button type="button" className={!st ? 'on' : ''} onClick={() => setSt('')}>
          <b>{caps.length}</b> items
        </button>
        <button
          type="button"
          className={st === 'moment' ? 'on' : ''}
          onClick={() => setSt(st === 'moment' ? '' : 'moment')}
        >
          <b>{all.length - caps.length}</b> marketable moments
        </button>
        {counts.map(s => (
          <button
            type="button"
            key={s.id}
            className={st === s.id ? 'on' : ''}
            onClick={() => setSt(st === s.id ? '' : s.id)}
          >
            <b>{s.n}</b> {s.label}
          </button>
        ))}
      </div>
      <div className="tools">
        <input
          type="search"
          className="search"
          placeholder="Filter cards"
          value={q}
          onChange={e => setQ(e.target.value)}
          aria-label="Filter cards"
        />
        <button type="button" className="btn sm ghost" onClick={() => setH(extra + 1)}>
          + Half-year
        </button>
        {lastHalfEmpty && (
          <button type="button" className="btn sm ghost" onClick={() => setH(extra - 1)}>
            − Empty half-year
          </button>
        )}
      </div>
    </header>
  );
}

/** the delivery grid: lanes by quarter, with drag and drop */
function DeliveryGrid({ s }: { s: RoadmapState }) {
  const { momOpen, setMomOpen, rv, lanes, now, quarters, match, all, caps, expedited } = s;
  return (
    <>
      {rv === 'delivery' && (
        <div className="gridwrap" tabIndex={0} aria-label="Roadmap grid: lanes by quarter">
          <div className="grid" style={{ gridTemplateColumns: `180px repeat(${quarters.length}, minmax(180px, 1fr))` }}>
            <div className="corner">Lane / quarter</div>
            {quarters.map(qq => (
              <div key={qq} className={`qh${qq === now ? ' now' : ''}`}>
                {qLabel(qq)}
                {qq === now && <span> now</span>}
              </div>
            ))}
            <div className="lh mom">
              <button type="button" className="linkish" aria-expanded={momOpen} onClick={() => setMomOpen(!momOpen)}>
                {momOpen ? '▾' : '▸'} Marketable moments
              </button>
              <span>what customers experience</span>
            </div>
            {quarters.map(qq =>
              momOpen ? (
                <Cell
                  key={qq}
                  quarters={quarters}
                  lane={null}
                  qq={qq}
                  kind="moment"
                  list={all.filter(c => c.kind === 'moment' && c.q === qq && match(c))}
                />
              ) : (
                <div key={qq} className="cell slim">
                  {all.filter(c => c.kind === 'moment' && c.q === qq).length || ''}
                </div>
              ),
            )}
            {expedited.length > 0 && (
              <>
                <div className="lh exp">
                  <b>Expedited</b>
                  <span>also kept in their own lane</span>
                </div>
                {quarters.map(qq => (
                  <div key={qq} className="cell">
                    {expedited
                      .filter(c => c.q === qq)
                      .map(c => (
                        <CardTile key={c.id} c={c} lane={null} />
                      ))}
                  </div>
                ))}
              </>
            )}
            {lanes.map(l => (
              <Lane key={l.id} l={l} quarters={quarters} list={caps.filter(c => c.lanes.includes(l.id) && match(c))} />
            ))}
            {caps.some(c => !c.lanes.length) && (
              <>
                <div className="lh">
                  <b>No lane</b>
                </div>
                {quarters.map(qq => (
                  <Cell
                    key={qq}
                    quarters={quarters}
                    lane={null}
                    qq={qq}
                    kind="capability"
                    list={caps.filter(c => !c.lanes.length && c.q === qq && match(c))}
                  />
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
