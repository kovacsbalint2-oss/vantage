import { allCards } from '../lib/data';
import { useState } from 'react';
import {
  EXT_TYPES,
  extConflict,
  extItems,
  isQ,
  qLabel,
  qNow,
  type Card,
  type Exposure,
  type ExtDep,
  type Goal,
} from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { aiReady, runAi } from '../aiui';
import { openModal, toast, write } from '../ui';

/** External dependencies: register, exposure set by a person with a reason, timing conflicts, card section and roadmap flag. */
const EXPO: Record<string, string> = { high: 'High', mid: 'Medium', low: 'Low', '': 'Not classified' };
const Badge = ({ e }: { e: Exposure }) => <span className={`xb x-${e || 'none'}`}>{EXPO[e]}</span>;
/* ---------- external dependencies ---------- */
/** state and actions of ExtList */
function useExtListState() {
  const a = useApi();
  const [f, setF] = useState<{ exp: string; conf: boolean }>({ exp: 'all', conf: false });
  const cs = allCards();
  const all = [...a.data.extdeps.values()];
  const ord: Record<string, number> = { high: 0, mid: 1, low: 2, '': 3 };
  const rows = all
    .filter(x => (f.exp === 'all' || x.exposure === (f.exp === 'none' ? '' : f.exp)) && (!f.conf || extConflict(x, cs)))
    .sort((x, y) => ord[x.exposure] - ord[y.exposure] || x.org.localeCompare(y.org));
  const chip = (v: string, l: string, n: number) => (
    <button
      type="button"
      className={`chipbtn${f.exp === v ? ' on' : ''}`}
      aria-pressed={f.exp === v}
      onClick={() => setF({ ...f, exp: v })}
    >
      {l} <b>{n}</b>
    </button>
  );
  return { a, f, setF, cs, all, rows, chip };
}
type ExtListState = ReturnType<typeof useExtListState>;

export function ExtList() {
  const s = useExtListState();
  return (
    <>
      <ExtFilters s={s} />
      <p className="hint">
        Exposure is set by a person, with a reason: criticality, timing, replaceability and consequence — not the number
        of links. A timing conflict means the dependency is expected after the earliest affected item starts.
      </p>
      <ExtTable s={s} />
    </>
  );
}
function extCsv(xs: ExtDep[]) {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const cs = allCards();
  const head = [
    'Organisation',
    'Dependency',
    'Type',
    'Expected',
    'Status',
    'Exposure',
    'Exposure reason',
    'Affected items',
    'Timing conflict',
    'Concepts',
    'Goals',
    'Contact',
    'Evidence',
  ];
  const lines = xs.map(x => {
    const k = extConflict(x, cs);
    return [
      x.org,
      x.name,
      x.type,
      x.due,
      x.status,
      EXPO[x.exposure],
      x.exposureWhy,
      extItems(x, cs)
        .map(c => c.title)
        .join('; '),
      k ? `expected ${k.due}, ${k.card.title} starts ${k.start}` : '',
      x.concepts.map(id => api.data.concepts.get(id)?.title || id).join('; '),
      x.goals.join('; '),
      x.contact,
      x.evidence,
    ]
      .map(q)
      .join(',');
  });
  const u = URL.createObjectURL(
    new Blob(['﻿' + [head.map(q).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' }),
  );
  const l = document.createElement('a');
  l.href = u;
  l.download = 'external-dependencies.csv';
  l.click();
  setTimeout(() => URL.revokeObjectURL(u), 1000);
}
const blankExt = (): Partial<ExtDep> => ({
  name: '',
  org: '',
  type: 'Development',
  desc: '',
  due: '',
  status: 'Expected',
  exposure: '',
  exposureWhy: '',
  cards: [],
  concepts: [],
  goals: [],
  decisions: [],
  contact: '',
  evidence: '',
});
export async function openExt(id?: string, pre: Partial<ExtDep> = {}) {
  const cur = id ? api.data.extdeps.get(id) : undefined;
  await openModal(close => <ExtForm x={cur} pre={pre} close={() => close()} />, true);
}
function Pick({
  label,
  opts,
  val,
  set,
  ro,
}: {
  label: string;
  opts: [string, string][];
  val: string[];
  set: (v: string[]) => void;
  ro: boolean;
}) {
  return (
    <fieldset className="pick">
      <legend>{label}</legend>
      <div>
        {opts.map(([id, t]) => (
          <label key={id} className="chk">
            <input
              type="checkbox"
              disabled={ro}
              checked={val.includes(id)}
              onChange={e => set(e.target.checked ? [...val, id] : val.filter(v => v !== id))}
            />{' '}
            {t}
          </label>
        ))}
        {!opts.length && <span className="hint">None.</span>}
      </div>
    </fieldset>
  );
}
/** state and actions of ExtForm */
function useExtFormState({ x, pre, close }: { x?: ExtDep; pre: Partial<ExtDep>; close: () => void }) {
  const a = useApi();
  const live = x ? a.data.extdeps.get(x.id) || x : undefined;
  const [v, setV] = useState<Partial<ExtDep>>(() => ({ ...blankExt(), ...(x || {}), ...pre }));
  const ro = !a.canWrite;
  const set = (p: Partial<ExtDep>) => setV({ ...v, ...p });
  const expChanged = (v.exposure || '') !== (x?.exposure || '') || (v.exposureWhy || '') !== (x?.exposureWhy || '');
  const k = live ? extConflict({ ...live, ...v } as ExtDep, allCards()) : null;
  const save = async () => {
    if (!v.name?.trim()) {
      toast('Give the dependency a name.');
      return;
    }
    if (v.exposure && !v.exposureWhy?.trim()) {
      toast('Exposure needs a reason.');
      return;
    }
    const { id: _i, rev: _r, createdAt: _c, createdBy: _b, updatedAt: _u, updatedBy: _w, ...data } = v as ExtDep;
    const why = expChanged && v.exposure ? `Exposure ${EXPO[v.exposure]}: ${v.exposureWhy}` : undefined;
    const ok = await write(f =>
      x
        ? api.patch<ExtDep>('extdeps', x.id, data, why || 'External dependency edited', f)
        : api.create<ExtDep>('extdeps', data, why || 'External dependency added'),
    );
    if (ok) {
      toast('Saved.');
      close();
    }
  };
  const del = async () => {
    if (!x) return;
    if (await write(() => api.remove('extdeps', x.id, 'External dependency removed'))) {
      toast('Moved to the trash.');
      close();
    }
  };
  const propose = async () => {
    if (!x) return;
    const r = await runAi<{ level: Exposure; why: string }>('exposure', { extId: x.id });
    if (r) toast(`✦ Proposal: ${EXPO[r.level]}. Use it or set your own.`);
  };
  const goals = a.data.strategy.get('main')?.goals || [];
  return { x, a, live, v, ro, set, k, save, del, propose, goals };
}
type ExtFormState = ReturnType<typeof useExtFormState>;

function ExtForm({ x, pre, close }: { x?: ExtDep; pre: Partial<ExtDep>; close: () => void }) {
  const s = useExtFormState({ x, pre, close });
  const { ro, k, save, del } = s;
  return (
    <div className="extf">
      <h3>{x ? x.name : 'New external dependency'}</h3>
      {k && (
        <p className="warnline">
          ⚠ Timing conflict: expected {k.due}, “{k.card.title}” starts {k.start}.
        </p>
      )}
      <ExtFields s={s} />
      <ExposureField s={s} />
      <ExtLinks s={s} />
      <div className="acts">
        {x && !ro && (
          <button type="button" className="btn ghost" onClick={del}>
            Delete
          </button>
        )}
        <span className="sp" />
        <button type="button" className="btn ghost" onClick={close}>
          {ro ? 'Close' : 'Cancel'}
        </button>
        {!ro && (
          <button type="button" className="btn pri" onClick={save}>
            Save
          </button>
        )}
      </div>
    </div>
  );
}
/** card drawer: the item's external dependencies */
export function ExtForCard({ c }: { c: Card }) {
  const a = useApi();
  const cs = allCards();
  const xs = [...a.data.extdeps.values()].filter(x => extItems(x, cs).some(y => y.id === c.id));
  return (
    <section className="dsec">
      <h3>External dependencies</h3>
      <ul className="deps">
        {xs.map(x => {
          const k = extConflict(x, cs);
          return (
            <li key={x.id}>
              <button type="button" className="linkish" onClick={() => openExt(x.id)}>
                {x.name}
              </button>{' '}
              <span className="hint">
                {x.org}
                {x.due ? ` · ${isQ(x.due) ? qLabel(x.due) : x.due}` : ''}
              </span>{' '}
              <Badge e={x.exposure} />
              {k && <span className="xconf"> ⚠ late</span>}
            </li>
          );
        })}
        {!xs.length && <li className="hint">None.</li>}
      </ul>
      {a.canWrite && (
        <button type="button" className="btn sm ghost" onClick={() => openExt(undefined, { cards: [c.id] })}>
          + External dependency
        </button>
      )}
    </section>
  );
}
/** roadmap tile badge: a high-exposure dependency, or one that arrives too late, touches this item */
export function ExtBadge({ c }: { c: Card }) {
  const a = useApi();
  if (c.kind === 'moment' || !a.data.extdeps.size) return null;
  const cs = allCards();
  const xs = [...a.data.extdeps.values()].filter(x => extItems(x, cs).some(y => y.id === c.id));
  const hi = xs.filter(x => x.exposure === 'high' || extConflict(x, cs)?.card.id === c.id);
  return hi.length ? (
    <span className="xflag" title={hi.map(x => `${x.org}: ${x.name}`).join('\n')}>
      ⚑ external
    </span>
  ) : null;
}

/** name, organisation, type, dates and description */
function ExtFields({ s }: { s: ExtFormState }) {
  const { v, ro, set } = s;
  return (
    <>
      <div className="grid2">
        <label className="field">
          Dependency
          <input value={v.name} readOnly={ro} onChange={e => set({ name: e.target.value })} />
        </label>
        <label className="field">
          Organisation
          <input value={v.org} readOnly={ro} onChange={e => set({ org: e.target.value })} />
        </label>
        <label className="field">
          Type
          <select value={v.type} disabled={ro} onChange={e => set({ type: e.target.value })}>
            {EXT_TYPES.map(t => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Expected delivery <span className="hint">quarter like {qNow()}, or YYYY-MM</span>
          <input value={v.due} readOnly={ro} onChange={e => set({ due: e.target.value })} />
        </label>
        <label className="field">
          Status
          <input value={v.status} readOnly={ro} onChange={e => set({ status: e.target.value })} />
        </label>
        <label className="field">
          Contact
          <input value={v.contact} readOnly={ro} onChange={e => set({ contact: e.target.value })} />
        </label>
      </div>
      <label className="field">
        What we need from them
        <textarea rows={2} value={v.desc} readOnly={ro} onChange={e => set({ desc: e.target.value })} />
      </label>
      <label className="field">
        Source / evidence
        <textarea rows={2} value={v.evidence} readOnly={ro} onChange={e => set({ evidence: e.target.value })} />
      </label>
    </>
  );
}

/** exposure with a required reason and the AI proposal */
function ExposureField({ s }: { s: ExtFormState }) {
  const { x, live, v, ro, set, propose } = s;
  return (
    <fieldset className="expo">
      <legend>Exposure</legend>
      <div className="vrow">
        {(['high', 'mid', 'low', ''] as Exposure[]).map(e => (
          <label key={e || 'none'} className="chk">
            <input
              type="radio"
              name="expo"
              disabled={ro}
              checked={(v.exposure || '') === e}
              onChange={() => set({ exposure: e })}
            />{' '}
            {EXPO[e]}
          </label>
        ))}
      </div>
      <label className="field">
        Reason <span className="hint">required when exposure is set</span>
        <textarea rows={2} value={v.exposureWhy} readOnly={ro} onChange={e => set({ exposureWhy: e.target.value })} />
      </label>
      {live?.aiExposure?.level && (
        <p className="hint">
          ✦ AI proposal: <b>{EXPO[live.aiExposure.level]}</b> — {live.aiExposure.why}{' '}
          {!ro && (
            <button
              type="button"
              className="linkish"
              onClick={() => set({ exposure: live.aiExposure!.level, exposureWhy: live.aiExposure!.why })}
            >
              Use the proposal
            </button>
          )}
        </p>
      )}
      {x && aiReady() && (
        <button type="button" className="btn sm ai" onClick={propose}>
          ✦ Propose exposure
        </button>
      )}
    </fieldset>
  );
}

/** links to items, concepts, goals and decisions */
function ExtLinks({ s }: { s: ExtFormState }) {
  const { a, v, ro, set, goals } = s;
  return (
    <>
      <Pick
        label="Roadmap items"
        ro={ro}
        opts={allCards()
          .filter(c => c.kind !== 'moment')
          .map(c => [c.id, `${c.title} (${qLabel(c.q)})`])}
        val={v.cards || []}
        set={cards => set({ cards })}
      />
      <Pick
        label="Concepts"
        ro={ro}
        opts={[...a.data.concepts.values()].map(c => [c.id, c.title])}
        val={v.concepts || []}
        set={concepts => set({ concepts })}
      />
      <div className="grid2">
        <Pick
          label="Goals"
          ro={ro}
          opts={goals.map((g: Goal) => [g.id, `${g.id} ${g.title}`])}
          val={v.goals || []}
          set={goals => set({ goals })}
        />
        <Pick
          label="Decisions"
          ro={ro}
          opts={[...a.data.decisions.values()].map(d => [d.id, d.title])}
          val={v.decisions || []}
          set={decisions => set({ decisions })}
        />
      </div>
    </>
  );
}

/** exposure and timing filters, export and add */
function ExtFilters({ s }: { s: ExtListState }) {
  const { a, f, setF, cs, all, chip } = s;
  return (
    <div className="xbar">
      {chip('all', 'All', all.length)}
      {chip('high', 'High', all.filter(x => x.exposure === 'high').length)}
      {chip('mid', 'Medium', all.filter(x => x.exposure === 'mid').length)}
      {chip('low', 'Low', all.filter(x => x.exposure === 'low').length)}
      {chip('none', 'Not classified', all.filter(x => !x.exposure).length)}
      <button
        type="button"
        className={`chipbtn${f.conf ? ' on' : ''}`}
        aria-pressed={f.conf}
        onClick={() => setF({ ...f, conf: !f.conf })}
      >
        ⚠ Timing conflict <b>{all.filter(x => extConflict(x, cs)).length}</b>
      </button>
      <span className="sp" />
      <button type="button" className="btn sm" onClick={() => extCsv(all)}>
        Export CSV
      </button>
      {a.canWrite && (
        <button type="button" className="btn sm pri" onClick={() => openExt()}>
          + External dependency
        </button>
      )}
    </div>
  );
}

/** the register as a table */
function ExtTable({ s }: { s: ExtListState }) {
  const { f, cs, rows } = s;
  return (
    <>
      {rows.length ? (
        <div className="tw">
          <table className="xtab">
            <thead>
              <tr>
                <th>Organisation</th>
                <th>Dependency</th>
                <th>Type</th>
                <th>Expected</th>
                <th>Exposure</th>
                <th>Affected</th>
                <th>Timing</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(x => {
                const k = extConflict(x, cs);
                return (
                  <tr
                    key={x.id}
                    tabIndex={0}
                    onClick={() => openExt(x.id)}
                    onKeyDown={e => e.key === 'Enter' && openExt(x.id)}
                  >
                    <td>{x.org || <span className="missing">missing</span>}</td>
                    <td>
                      <b>{x.name}</b>
                      {x.desc && <div className="hint">{x.desc.slice(0, 120)}</div>}
                    </td>
                    <td>{x.type}</td>
                    <td>{x.due ? isQ(x.due) ? qLabel(x.due) : x.due : <span className="missing">missing</span>}</td>
                    <td>
                      <Badge e={x.exposure} />
                      {x.exposure && x.exposureWhy && <div className="hint">{x.exposureWhy}</div>}
                      {!x.exposure && x.aiExposure?.level && (
                        <div className="hint">✦ proposal: {EXPO[x.aiExposure.level]}</div>
                      )}
                    </td>
                    <td>{extItems(x, cs).length || '—'}</td>
                    <td>
                      {k ? (
                        <span className="xconf">
                          ⚠ expected {k.due}, “{k.card.title}” starts {k.start}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="empty">
          No external dependency{f.exp !== 'all' || f.conf ? ' matches the filter' : ' recorded yet'}.
        </p>
      )}
    </>
  );
}
