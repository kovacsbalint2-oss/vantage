import { useState } from 'react';
import {
  PI_PRIORITIES,
  STATUS,
  doubleClaimed,
  goalProgress,
  piGoalsOf,
  piItems,
  piStats,
  qAdd,
  qIdx,
  qLabel,
  qNow,
  unassignedItems,
  type Card,
  type Pi,
  type PiGoal,
  type PiObjective,
  type PiPriority,
} from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { aiReady, runAi } from '../aiui';
import { openModal, toast } from '../ui';
import { copyHtml, downloadText, escapeHtml, htmlDocument, printHtml } from '../lib/files';
import { splitLines } from '../lib/data';
import { openCard } from './CardDrawer';

/** PI goals: per planning interval (a roadmap quarter) the goals we commit to, their key results, the roadmap items that
 *  deliver them, progress from those items, and an explicit close with the outcome. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ENDS = [31, 30, 30, 31];
const fmt = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};
/** the PI's dates: its own record when the PI does not follow the calendar quarter, else the quarter */
function piDates(pi: string, own?: Pi) {
  if (own) return `${own.name ? `${own.name} · ` : ''}${fmt(own.start)} – ${fmt(own.end)}`;
  const y = `20${pi.slice(0, 2)}`,
    n = +pi[3] - 1;
  return `${MONTHS[n * 3]} 1 – ${MONTHS[n * 3 + 2]} ${ENDS[n]}, ${y}`;
}
function relLabel(pi: string) {
  const d = qIdx(pi) - qIdx(qNow());
  return d === 0 ? 'current' : d === -1 ? 'previous' : d === 1 ? 'next' : '';
}
const prioLabel = (p: PiPriority) => PI_PRIORITIES.find(x => x.id === p)?.label || p;
const statusLabel = (c: Card) => STATUS.find(s => s.id === c.status)?.label || c.status;

async function attempt(f: () => Promise<unknown>, ok?: string) {
  try {
    await f();
    if (ok) toast(ok);
    return true;
  } catch (e) {
    toast((e as Error).message);
    return false;
  }
}

/** state and actions of the view */
function usePiGoals() {
  const a = useApi();
  const [pi, setPi] = useState(qNow);
  const [only, setOnly] = useState<PiPriority | ''>('');
  const all = piGoalsOf(a.data.pigoals.values(), pi);
  const goals = only ? all.filter(g => g.priority === only) : all;
  const cards = a.data.cards;
  const strategyGoals = a.data.strategy.get('main')?.goals || [];
  return {
    pi,
    setPi,
    only,
    setOnly,
    all,
    goals,
    cards,
    strategyGoals,
    ro: !a.canWrite,
    stats: piStats(all, cards),
    items: piItems(cards.values(), pi),
    free: unassignedItems(all, cards.values(), pi),
    twice: doubleClaimed(all),
    scope: a.data.piscopes.get(`pi-${pi}`),
    own: a.data.pis.get(pi),
    admin: a.me.role === 'admin',
  };
}
type S = ReturnType<typeof usePiGoals>;

export function PiGoalsView() {
  const s = usePiGoals();
  return (
    <section className="view pigoals" aria-labelledby="pg-h">
      <div className="vrow pg-top">
        <h1 id="pg-h">PI goals</h1>
        <PiPicker s={s} />
      </div>
      <p className="hint">
        {qLabel(s.pi)} · {piDates(s.pi, s.own)} — what this planning interval must achieve, how we measure it, and which
        roadmap items deliver it.{' '}
        {s.admin && (
          <button type="button" className="linkish" onClick={() => editPiDates(s)}>
            {s.own ? 'Change dates' : 'Set dates'}
          </button>
        )}
      </p>
      <PiActions s={s} />
      <PiSummary s={s} />
      {s.free.length > 0 && <Unassigned s={s} />}
      {s.goals.length ? <GoalTable s={s} /> : <Empty s={s} />}
    </section>
  );
}

function PiPicker({ s }: { s: S }) {
  const now = qNow();
  const opts = [...new Set([...Array.from({ length: 9 }, (_, i) => qAdd(now, i - 4)), s.pi])].sort(
    (a, b) => qIdx(a) - qIdx(b),
  );
  return (
    <div className="pg-pick">
      {s.pi !== now && (
        <button type="button" className="btn sm ghost" onClick={() => s.setPi(now)}>
          Current
        </button>
      )}
      <div className="seg">
        <button type="button" className="ib" aria-label="Previous PI" onClick={() => s.setPi(qAdd(s.pi, -1))}>
          ‹
        </button>
        <select aria-label="PI" value={s.pi} onChange={e => s.setPi(e.target.value)}>
          {opts.map(q => (
            <option key={q} value={q}>
              {qLabel(q)}
              {relLabel(q) ? ` · ${relLabel(q)}` : ''}
            </option>
          ))}
        </select>
        <button type="button" className="ib" aria-label="Next PI" onClick={() => s.setPi(qAdd(s.pi, 1))}>
          ›
        </button>
      </div>
    </div>
  );
}

/* ---------- toolbar: exports, new goal, draft from the roadmap ---------- */
function PiActions({ s }: { s: S }) {
  const html = () => goalsHtml(s.pi, s.all, s.cards, s.own);
  const title = `PI ${qLabel(s.pi)} goals`;
  return (
    <div className="vrow pg-actions">
      <button
        type="button"
        className="btn sm"
        onClick={async () =>
          toast(
            (await copyHtml(html()))
              ? 'Copied. Paste it into the Confluence page.'
              : 'The browser did not allow copying. Use Word.',
          )
        }
      >
        Copy for Confluence
      </button>
      <button
        type="button"
        className="btn sm"
        onClick={() => downloadText(`PI-${s.pi}-goals.doc`, htmlDocument(title, html()), 'application/msword')}
      >
        Word
      </button>
      <button
        type="button"
        className="btn sm"
        onClick={() => printHtml(title, html()) || toast('The browser blocked the print window.')}
      >
        PDF
      </button>
      {!s.ro && (
        <>
          <span className="sp" />
          <button type="button" className="btn sm" onClick={() => editGoal(s)}>
            + Goal
          </button>
          {s.free.length > 0 && (
            <button type="button" className="btn sm ai" onClick={() => draftGoals(s)}>
              ✦ Draft from {s.free.length} unlinked item{s.free.length === 1 ? '' : 's'}
            </button>
          )}
        </>
      )}
    </div>
  );
}

/* ---------- headline numbers ---------- */
function PiSummary({ s }: { s: S }) {
  const t = s.stats;
  const pct = t.items ? Math.round((t.done / t.items) * 100) : 0;
  return (
    <div className="pg-sum">
      <div>
        <b>{t.goals}</b>
        <span>goals</span>
      </div>
      <div>
        <b>{t.krs}</b>
        <span>key results</span>
      </div>
      <div>
        <b>{t.items}</b>
        <span>roadmap items</span>
      </div>
      <div className="wide">
        <b>
          {t.done}/{t.items}
        </b>
        <span>items done</span>
        <i className="bar" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </i>
      </div>
      <div className="wide">
        <b>
          {t.closed}/{t.goals}
        </b>
        <span>goals closed{t.closed ? `: ${t.success} achieved, ${t.failed} missed` : ''}</span>
      </div>
      <div className="pg-prios" role="group" aria-label="Filter by priority">
        {PI_PRIORITIES.map(p => (
          <button
            key={p.id}
            type="button"
            className={`pp p-${p.id}${s.only === p.id ? ' on' : ''}`}
            aria-pressed={s.only === p.id}
            onClick={() => s.setOnly(s.only === p.id ? '' : p.id)}
          >
            {p.label} <b>{t[p.id]}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- roadmap items of the PI that no goal claims ---------- */
function Unassigned({ s }: { s: S }) {
  return (
    <details className="pg-free">
      <summary>
        <b>
          {s.free.length} roadmap item{s.free.length === 1 ? '' : 's'} in {qLabel(s.pi)} not linked to a goal
        </b>
        <span className="hint"> — every item of the PI should serve one goal, or be a conscious exception.</span>
      </summary>
      <ul>
        {s.free.map(c => (
          <li key={c.id}>
            <span className={`st s-${c.status}`}>{statusLabel(c)}</span>
            <button type="button" className="linkish" onClick={() => openCard(c.id)}>
              {c.title}
            </button>
            {!s.ro && s.all.length > 0 && (
              <select
                aria-label={`Add “${c.title}” to a goal`}
                value=""
                onChange={e => {
                  const g = s.all.find(x => x.id === e.target.value);
                  if (g) attempt(() => api.patch<PiGoal>('pigoals', g.id, { caps: [...g.caps, c.id] }), 'Linked.');
                }}
              >
                <option value="">Add to goal…</option>
                {s.all.map(g => (
                  <option key={g.id} value={g.id}>
                    {g.title}
                  </option>
                ))}
              </select>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Empty({ s }: { s: S }) {
  return (
    <div className="pg-empty">
      <p>
        <b>No goals for {qLabel(s.pi)} yet.</b>
      </p>
      <p className="hint">
        {s.items.length
          ? `${s.items.length} roadmap item(s) are planned for this PI. Draft goals from them, or add one yourself.`
          : 'Plan roadmap items into this quarter, then set the goals they serve.'}
      </p>
      {!s.ro && (
        <div className="vrow">
          <button type="button" className="btn sm pri" onClick={() => editGoal(s)}>
            + Goal
          </button>
          {s.items.length > 0 && (
            <button type="button" className="btn sm ai" onClick={() => draftGoals(s)}>
              ✦ Draft from the roadmap
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- the goal list ---------- */
function GoalTable({ s }: { s: S }) {
  return (
    <div className="pg-list" role="table" aria-label={`Goals of ${qLabel(s.pi)}`}>
      <div className="pg-head" role="row">
        <span role="columnheader">Goal</span>
        <span role="columnheader">Key results</span>
        <span role="columnheader">Roadmap items</span>
        <span role="columnheader">Status</span>
      </div>
      {s.goals.map(g => (
        <GoalRow key={g.id} s={s} g={g} n={s.all.indexOf(g) + 1} />
      ))}
    </div>
  );
}

function GoalRow({ s, g, n }: { s: S; g: PiGoal; n: number }) {
  const [open, setOpen] = useState(false);
  const out = g.closed?.outcome;
  const sg = s.strategyGoals.find(x => x.id === g.goal);
  return (
    <article className={`pg-row${out ? ` closed ${out}` : ''}`} role="row">
      <div className="pg-goal" role="cell">
        <span className="pg-n">{n}</span>
        <div>
          <h3>{g.title}</h3>
          <div className="pg-tags">
            <span className={`pp p-${g.priority}`}>{prioLabel(g.priority)}</span>
            {out && <span className={`oc ${out}`}>{out === 'success' ? '✓ Achieved' : '✕ Missed'}</span>}
            {sg && (
              <span className="gchip" title={sg.title}>
                {sg.id}
              </span>
            )}
          </div>
          {g.context && (
            <p className={`pg-ctx${open ? ' open' : ''}`}>
              {g.context}{' '}
              {g.context.length > 140 && (
                <button type="button" className="linkish" onClick={() => setOpen(!open)}>
                  {open ? 'Less' : 'More'}
                </button>
              )}
            </p>
          )}
          {g.closed && (
            <p className={`pg-close ${out}`}>
              <b>{out === 'success' ? 'Achieved' : 'Missed'}:</b> {g.closed.note || '—'}
            </p>
          )}
        </div>
      </div>
      <div role="cell">
        {g.krs.length ? (
          <ul className="pg-krs">
            {g.krs.map((k, i) => (
              <li key={i}>{k}</li>
            ))}
          </ul>
        ) : (
          <span className="hint">No key result yet.</span>
        )}
      </div>
      <GoalItems s={s} g={g} />
      <GoalStatus s={s} g={g} n={n} />
    </article>
  );
}

function GoalItems({ s, g }: { s: S; g: PiGoal }) {
  const [all, setAll] = useState(false);
  const cs = g.caps.map(id => s.cards.get(id)).filter((c): c is Card => !!c);
  const shown = all ? cs : cs.slice(0, 5);
  if (!cs.length)
    return (
      <div role="cell">
        <span className="hint">No roadmap item.</span>
      </div>
    );
  return (
    <div role="cell">
      <ul className="pg-items">
        {shown.map(c => (
          <li key={c.id} className={s.twice.includes(c.id) ? 'twice' : ''}>
            <button type="button" className="linkish" onClick={() => openCard(c.id)}>
              {c.title}
            </button>
            <span className={`st s-${c.status}`}>{statusLabel(c)}</span>
            {c.q !== g.pi && <span className="tag warn">moved to {qLabel(c.q)}</span>}
          </li>
        ))}
      </ul>
      {cs.length > 5 && (
        <button type="button" className="linkish" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `+ ${cs.length - 5} more`}
        </button>
      )}
    </div>
  );
}

function GoalStatus({ s, g, n }: { s: S; g: PiGoal; n: number }) {
  const p = goalProgress(g, s.cards);
  const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
  return (
    <div className="pg-status" role="cell">
      {g.closed ? (
        <b className={`oc-t ${g.closed.outcome}`}>Closed — {g.closed.outcome === 'success' ? 'achieved' : 'missed'}</b>
      ) : (
        <b>{p.total ? (p.done === p.total ? 'Items done' : 'In progress') : 'No items'}</b>
      )}
      {p.total > 0 && (
        <>
          <span className="hint">
            {p.done}/{p.total} items done
          </span>
          <i className="bar" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </i>
        </>
      )}
      {!s.ro && <GoalMenu s={s} g={g} n={n} />}
    </div>
  );
}

function GoalMenu({ s, g, n }: { s: S; g: PiGoal; n: number }) {
  const i = n - 1;
  const neighbour = (d: number) => s.all[i + d];
  const swap = (d: number) => {
    const o = neighbour(d);
    if (!o) return;
    /* one transaction, so a failed half never leaves two goals with the same place */
    attempt(() =>
      api.batch([
        { col: 'pigoals', id: g.id, set: { order: o.order }, reason: 'PI goal moved' },
        {
          col: 'pigoals',
          id: o.id,
          set: { order: g.order === o.order ? g.order + d : g.order },
          reason: 'PI goal moved',
        },
      ]),
    );
  };
  return (
    <div className="pg-menu">
      <button type="button" className="btn sm" onClick={() => closeGoal(g)}>
        {g.closed ? 'Reopen' : 'Close'}
      </button>
      <details className="more">
        <summary className="btn sm ghost" aria-label={`More actions for ${g.title}`}>
          ⋯
        </summary>
        <div className="mmenu" role="menu">
          <button type="button" role="menuitem" onClick={() => editGoal(s, g)}>
            Edit
          </button>
          <button type="button" role="menuitem" disabled={!neighbour(-1)} onClick={() => swap(-1)}>
            Move up
          </button>
          <button type="button" role="menuitem" disabled={!neighbour(1)} onClick={() => swap(1)}>
            Move down
          </button>
          <button type="button" role="menuitem" className="danger" onClick={() => deleteGoal(g)}>
            Delete
          </button>
        </div>
      </details>
    </div>
  );
}

/* ---------- PI dates (admin): a PI may start and end off the calendar quarter ---------- */
async function editPiDates(s: S) {
  const v = await openModal<{ start: string; end: string; name: string } | null>(close => (
    <PiDatesForm s={s} close={close} />
  ));
  if (v === undefined) return;
  if (v === null) {
    if (s.own) await attempt(() => api.remove('pis', s.pi, 'PI dates reset to the calendar quarter'), 'Reset.');
    return;
  }
  if (s.own) await attempt(() => api.patch<Pi>('pis', s.pi, v, 'PI dates changed'), 'Saved.');
  else await attempt(() => api.create<Pi>('pis', v, 'PI dates set', s.pi), 'Saved.');
}

function PiDatesForm({ s, close }: { s: S; close: (v?: { start: string; end: string; name: string } | null) => void }) {
  const n = +s.pi[3] - 1,
    y = `20${s.pi.slice(0, 2)}`;
  const [start, setStart] = useState(s.own?.start || `${y}-${String(n * 3 + 1).padStart(2, '0')}-01`);
  const [end, setEnd] = useState(s.own?.end || `${y}-${String(n * 3 + 3).padStart(2, '0')}-${ENDS[n]}`);
  const [name, setName] = useState(s.own?.name || '');
  return (
    <form
      className="pg-form"
      onSubmit={e => {
        e.preventDefault();
        if (end >= start) close({ start, end, name: name.trim() });
      }}
    >
      <h2>Dates of {qLabel(s.pi)}</h2>
      <p className="hint">
        Roadmap items still plan by quarter; these dates show when this PI actually runs. Everyone sees the change.
      </p>
      <div className="row">
        <label className="field">
          <span className="flab">Starts</span>
          <input type="date" value={start} required onChange={e => setStart(e.target.value)} />
        </label>
        <label className="field">
          <span className="flab">Ends</span>
          <input type="date" value={end} min={start} required onChange={e => setEnd(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span className="flab">Name (optional, e.g. PI 27.1)</span>
        <input value={name} onChange={e => setName(e.target.value)} />
      </label>
      <div className="vrow end">
        {s.own && (
          <button type="button" className="btn ghost" onClick={() => close(null)}>
            Use the calendar quarter
          </button>
        )}
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className="btn pri">
          Save dates
        </button>
      </div>
    </form>
  );
}

/* ---------- dialogs ---------- */
type GoalDraft = Pick<PiGoal, 'title' | 'context' | 'priority' | 'krs' | 'caps' | 'goal' | 'deps'>;

async function editGoal(s: S, g?: PiGoal) {
  const v = await openModal<GoalDraft>(close => <GoalForm s={s} g={g} close={close} />, true);
  if (!v) return;
  if (g) await attempt(() => api.patch<PiGoal>('pigoals', g.id, v, 'PI goal edited'), 'Saved.');
  else {
    const order = Math.max(0, ...s.all.map(x => x.order)) + 1;
    await attempt(() => api.create<PiGoal>('pigoals', { ...v, pi: s.pi, order }, 'PI goal added'), 'Goal added.');
  }
}

function GoalForm({ s, g, close }: { s: S; g?: PiGoal; close: (v?: GoalDraft) => void }) {
  const [v, setV] = useState<GoalDraft>(
    g
      ? {
          title: g.title,
          context: g.context,
          priority: g.priority,
          krs: g.krs,
          caps: g.caps,
          goal: g.goal,
          deps: g.deps,
        }
      : { title: '', context: '', priority: 'committed', krs: [], caps: [], goal: '', deps: '' },
  );
  const [krs, setKrs] = useState(v.krs.join('\n'));
  const set = (p: Partial<GoalDraft>) => setV({ ...v, ...p });
  const others = new Set(s.all.filter(x => x.id !== g?.id).flatMap(x => x.caps));
  return (
    <form
      className="pg-form"
      onSubmit={e => {
        e.preventDefault();
        if (!v.title.trim()) return;
        close({ ...v, title: v.title.trim(), krs: splitLines(krs) });
      }}
    >
      <h2>{g ? 'Edit goal' : `New goal for ${qLabel(s.pi)}`}</h2>
      <label className="field">
        <span className="flab">Goal</span>
        <input value={v.title} autoFocus required onChange={e => set({ title: e.target.value })} />
      </label>
      <label className="field">
        <span className="flab">Why, and what it changes</span>
        <textarea rows={3} value={v.context} onChange={e => set({ context: e.target.value })} />
      </label>
      <div className="row">
        <label className="field">
          <span className="flab">Priority</span>
          <select value={v.priority} onChange={e => set({ priority: e.target.value as PiPriority })}>
            {PI_PRIORITIES.map(p => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="flab">Strategy goal</span>
          <select value={v.goal} onChange={e => set({ goal: e.target.value })}>
            <option value="">—</option>
            {s.strategyGoals.map(x => (
              <option key={x.id} value={x.id}>
                {x.id} · {x.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className="field">
        <span className="flab">Key results — one per line, each measurable or yes/no</span>
        <textarea rows={3} value={krs} onChange={e => setKrs(e.target.value)} />
      </label>
      <ItemPool s={s} v={v} set={set} others={others} />
      <label className="field">
        <span className="flab">Dependencies</span>
        <textarea rows={2} value={v.deps} onChange={e => set({ deps: e.target.value })} />
      </label>
      <div className="vrow end">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className="btn pri">
          {g ? 'Save' : 'Add goal'}
        </button>
      </div>
    </form>
  );
}

function ItemPool({
  s,
  v,
  set,
  others,
}: {
  s: S;
  v: GoalDraft;
  set: (p: Partial<GoalDraft>) => void;
  others: Set<string>;
}) {
  const pool = [...new Set([...s.items.map(c => c.id), ...v.caps])]
    .map(id => s.cards.get(id))
    .filter(Boolean) as Card[];
  return (
    <fieldset className="field pg-pool">
      <legend className="flab">Roadmap items of {qLabel(s.pi)} that deliver it</legend>
      {pool.length ? (
        pool.map(c => (
          <label key={c.id} className={`chk${others.has(c.id) ? ' taken' : ''}`}>
            <input
              type="checkbox"
              checked={v.caps.includes(c.id)}
              disabled={others.has(c.id) && !v.caps.includes(c.id)}
              onChange={e => set({ caps: e.target.checked ? [...v.caps, c.id] : v.caps.filter(x => x !== c.id) })}
            />
            {c.title}
            {others.has(c.id) && <span className="hint"> — serves another goal</span>}
          </label>
        ))
      ) : (
        <p className="hint">No roadmap item is planned for this quarter.</p>
      )}
    </fieldset>
  );
}

async function closeGoal(g: PiGoal) {
  if (g.closed) {
    await attempt(() => api.patch<PiGoal>('pigoals', g.id, { closed: undefined }, 'PI goal reopened'), 'Reopened.');
    return;
  }
  const v = await openModal<{ outcome: 'success' | 'failed'; note: string }>(close => (
    <CloseForm g={g} close={close} />
  ));
  if (!v) return;
  const closed = { ...v, at: new Date().toISOString(), by: api.name };
  await attempt(() => api.patch<PiGoal>('pigoals', g.id, { closed }, `PI goal closed: ${v.outcome}`), 'Closed.');
}

function CloseForm({ g, close }: { g: PiGoal; close: (v?: { outcome: 'success' | 'failed'; note: string }) => void }) {
  const [outcome, setOutcome] = useState<'success' | 'failed'>('success');
  const [note, setNote] = useState('');
  return (
    <form
      className="pg-form"
      onSubmit={e => {
        e.preventDefault();
        if (outcome === 'failed' && !note.trim()) return;
        close({ outcome, note: note.trim() });
      }}
    >
      <h2>Close “{g.title}”</h2>
      <div className="seg2" role="radiogroup" aria-label="Outcome">
        {(['success', 'failed'] as const).map(o => (
          <label key={o} className={outcome === o ? 'on' : ''}>
            <input type="radio" name="oc" checked={outcome === o} onChange={() => setOutcome(o)} />
            {o === 'success' ? '✓ Achieved' : '✕ Missed'}
          </label>
        ))}
      </div>
      <label className="field">
        <span className="flab">
          {outcome === 'failed' ? 'Why it was missed, and what happens next' : 'Note (optional)'}
        </span>
        <textarea rows={3} value={note} required={outcome === 'failed'} onChange={e => setNote(e.target.value)} />
      </label>
      <div className="vrow end">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button type="submit" className="btn pri">
          Close goal
        </button>
      </div>
    </form>
  );
}

async function deleteGoal(g: PiGoal) {
  const ok = await openModal<boolean>(close => (
    <div className="pg-form">
      <h2>Delete “{g.title}”?</h2>
      <p className="hint">The goal goes to the trash; its roadmap items stay on the roadmap.</p>
      <div className="vrow end">
        <button type="button" className="btn ghost" onClick={() => close(false)}>
          Cancel
        </button>
        <button type="button" className="btn danger" onClick={() => close(true)}>
          Delete goal
        </button>
      </div>
    </div>
  ));
  if (ok)
    await attempt(() => api.remove('pigoals', g.id, 'PI goal deleted'), 'Deleted. You can restore it from the trash.');
}

/* ---------- draft from the roadmap (rules, or the AI when it is on) ---------- */
async function draftGoals(s: S) {
  let os: PiObjective[] = [];
  if (aiReady()) {
    const r = await runAi<{ objectives: PiObjective[] }>('pi_scope', { pi: s.pi, instruction: '' });
    os = r?.objectives || [];
  } else {
    const ok = await attempt(async () => {
      os = (await api.req<{ objectives: PiObjective[] }>('GET', `/api/pi/${s.pi}/draft`)).objectives;
    });
    if (!ok) return;
  }
  const taken = new Set(s.all.flatMap(g => g.caps));
  const drafts = os
    .map(o => ({ ...o, caps: (o.caps || []).filter(c => !taken.has(c)) }))
    .filter(o => o.caps.length || !s.all.length);
  if (!drafts.length) return toast('Every roadmap item of this PI already serves a goal.');
  const yes = await openModal<boolean>(close => <DraftPreview drafts={drafts} close={close} s={s} />, true);
  if (!yes) return;
  let order = Math.max(0, ...s.all.map(x => x.order));
  for (const o of drafts) {
    const krs = (o.krs || []).map(k => (typeof k === 'string' ? k : k.t)).filter(Boolean);
    await attempt(() =>
      api.create<PiGoal>(
        'pigoals',
        {
          pi: s.pi,
          order: ++order,
          title: o.title,
          context: o.context,
          priority: 'committed',
          krs,
          caps: o.caps,
          goal: o.goal,
          deps: o.deps,
        },
        'PI goal drafted from the roadmap',
      ),
    );
  }
  toast(`${drafts.length} goal(s) added. Review the key results.`);
}

function DraftPreview({ drafts, close, s }: { drafts: PiObjective[]; close: (v?: boolean) => void; s: S }) {
  return (
    <div className="pg-form">
      <h2>
        ✦ {drafts.length} draft goal(s) for {qLabel(s.pi)}
      </h2>
      <p className="hint">Grouped by service concept. They are added as Committed; adjust them afterwards.</p>
      <ol className="pg-draft">
        {drafts.map((o, i) => (
          <li key={i}>
            <b>{o.title}</b>
            <span className="hint">
              {' '}
              — {o.caps.length} item(s), {o.krs.length} key result(s)
            </span>
          </li>
        ))}
      </ol>
      <div className="vrow end">
        <button type="button" className="btn ghost" onClick={() => close(false)}>
          Cancel
        </button>
        <button type="button" className="btn pri" onClick={() => close(true)}>
          Add {drafts.length} goal(s)
        </button>
      </div>
    </div>
  );
}

/* ---------- export ---------- */
function goalsHtml(pi: string, goals: PiGoal[], cards: Map<string, Card>, own?: Pi) {
  const row = (g: PiGoal, i: number) => {
    const items = g.caps
      .map(id => cards.get(id))
      .filter((c): c is Card => !!c)
      .map(c => `<li>${escapeHtml(c.title)} — ${escapeHtml(statusLabel(c))}</li>`)
      .join('');
    const out = g.closed
      ? `${g.closed.outcome === 'success' ? 'Achieved' : 'Missed'}${g.closed.note ? `: ${escapeHtml(g.closed.note)}` : ''}`
      : 'Open';
    return `<tr><td>${i + 1}</td><td><b>${escapeHtml(g.title)}</b><br>${escapeHtml(g.context)}</td><td><ul>${g.krs.map(k => `<li>${escapeHtml(k)}</li>`).join('')}</ul></td><td><ul>${items}</ul></td><td>${escapeHtml(prioLabel(g.priority))}</td><td>${escapeHtml(g.deps)}</td><td>${out}</td></tr>`;
  };
  return `<h1>PI ${escapeHtml(qLabel(pi))} — goals</h1><p>${escapeHtml(piDates(pi, own))}</p><table border="1" cellpadding="6" style="border-collapse:collapse"><thead><tr><th>#</th><th>Goal</th><th>Key results</th><th>Roadmap items</th><th>Priority</th><th>Dependencies</th><th>Outcome</th></tr></thead><tbody>${goals.map(row).join('')}</tbody></table>`;
}
