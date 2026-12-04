import { copyHtml, escapeHtml, htmlDocument, printHtml, downloadText } from '../lib/files';
import { splitLines, upsert } from '../lib/data';
import { useEffect, useState } from 'react';
import { qAdd, qLabel, qNow, type Card, type PiObjective, type PiScope } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { aiFeedback, aiReady, runAi, askInstruction } from '../aiui';
import { toast } from '../ui';
import { openCard } from './CardDrawer';

/** PI input scope: objectives for the next planning interval, drafted from the roadmap or with AI, exported for Confluence, Word or PDF. */

type Draft = { objectives: PiObjective[]; engine: 'rules' | 'ai' };
const fromAi = (o: Record<string, unknown>): PiObjective => ({
  title: String(o.title || ''),
  context: String(o.context || ''),
  caps: (o.caps as string[]) || [],
  krs: ((o.krs as unknown[]) || []).map(k =>
    typeof k === 'string' ? { t: k, status: 'proposal' as const } : (k as PiObjective['krs'][number]),
  ),
  prio: String(o.prio || ''),
  deps: String(o.deps || ''),
  deadline: String(o.deadline || ''),
  clarify: String(o.clarify || ''),
  goal: String(o.goal || ''),
});

/** the draft being edited for one PI, with a local undo stack; undoing an AI draft asks for feedback */
function useDraftHistory(pi: string, saved: PiScope | undefined) {
  const [d, setD] = useState<Draft | null>(null);
  const [undo, setUndo] = useState<{ d: Draft | null; ai: boolean }[]>([]);
  const load = () => (saved ? { objectives: saved.objectives, engine: saved.engine } : null);
  useEffect(() => {
    setD(load());
    setUndo([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new PI starts from its saved scope
  }, [pi]);
  useEffect(() => {
    if (saved && !d) setD(load());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- pick up a scope saved elsewhere, never overwrite a draft
  }, [saved?.rev]);
  const put = (n: Draft | null, ai = false) => {
    setUndo([...undo, { d, ai }].slice(-20));
    setD(n);
  };
  const back = () => {
    const l = undo[undo.length - 1];
    if (!l) return;
    setUndo(undo.slice(0, -1));
    setD(l.d);
    if (l.ai || d?.engine === 'ai') aiFeedback('pi_scope', `PI ${pi}`);
  };
  return { d, setD, undo, setUndo, load, put, back };
}

/** state and actions of PiScopeView */
function usePiScopeViewState() {
  const a = useApi();
  const [pi, setPi] = useState(() => qAdd(qNow(), 1));
  const saved = a.data.piscopes.get(`pi-${pi}`);
  const { d, setD, undo, put, back } = useDraftHistory(pi, saved);
  const ro = !a.canWrite;
  const cards = [...a.data.cards.values()].filter(c => c.q === pi && c.kind !== 'moment');
  const goals = a.data.strategy.get('main')?.goals || [];
  const rules = async () => {
    try {
      const r = await api.req<Draft>('GET', `/api/pi/${pi}/draft`);
      put(r);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const ai = async (instruction = '') => {
    const r = await runAi<{ objectives: Record<string, unknown>[] }>('pi_scope', { pi, instruction });
    if (r?.objectives) {
      put({ objectives: r.objectives.map(fromAi), engine: 'ai' }, true);
      toast('AI draft ready. Review it before saving.');
    }
  };
  const redraft = async () => {
    const i = await askInstruction(
      '✦ Redraft with an instruction',
      'e.g. merge the two fleet objectives; keep key results measurable',
      'Redraft',
    );
    if (i) ai(i);
  };
  const save = async () => {
    if (!d) return;
    const body = scopeRecord(pi, d, saved);
    const ok = await upsert<PiScope>(
      'piscopes',
      `pi-${pi}`,
      body,
      saved ? `PI ${pi} input scope saved` : `PI ${pi} input scope created`,
    );
    if (ok) toast('Saved.');
  };
  const set = (i: number, p: Partial<PiObjective>) =>
    d && setD({ ...d, objectives: d.objectives.map((o, j) => (j === i ? { ...o, ...p } : o)) });
  const count = new Map<string, number>();
  d?.objectives.forEach(o => o.caps.forEach(c => count.set(c, (count.get(c) || 0) + 1)));
  const none = cards.filter(c => !count.get(c.id)),
    many = cards.filter(c => (count.get(c.id) || 0) > 1);
  const title = (id: string) => a.data.cards.get(id)?.title || id;
  return { pi, setPi, saved, d, undo, put, back, ro, cards, goals, rules, ai, redraft, save, set, none, many, title };
}
type PiScopeViewState = ReturnType<typeof usePiScopeViewState>;

/** the stored PI scope, with one history line per save */
const scopeRecord = (pi: string, d: Draft, saved: PiScope | undefined): Partial<PiScope> => ({
  pi,
  objectives: d.objectives,
  engine: d.engine,
  history: [
    ...(saved?.history || []),
    { at: new Date().toISOString(), by: api.name, request: d.engine, changes: [`${d.objectives.length} objective(s)`] },
  ],
});

export function PiScopeView() {
  const s = usePiScopeViewState();
  const { pi, saved, d, ro, cards, put } = s;
  return (
    <section className="view">
      <h1>PI input scope</h1>
      <PiToolbar s={s} />
      <p className="hint">
        {cards.length} roadmap item(s) planned for {qLabel(pi)}.{' '}
        {saved ? `Saved ${new Date(saved.updatedAt).toLocaleString('en-GB')} by ${saved.updatedBy}.` : 'Not saved yet.'}
        {d ? ` Source: ${d.engine === 'ai' ? 'AI draft — review it' : 'rules'}.` : ''}
      </p>
      <PiWarnings s={s} />
      {!d ? (
        <p className="empty">
          No scope for {qLabel(pi)} yet. {!ro && 'Start with a draft from the roadmap.'}
        </p>
      ) : (
        <>
          <div className="pitbl">
            {d.objectives.map((o, i) => (
              <ObjectiveCard s={s} d={d} key={i} o={o} i={i} />
            ))}
          </div>
          {!ro && (
            <button
              type="button"
              className="btn sm ghost"
              onClick={() =>
                put({
                  ...d,
                  objectives: [
                    ...d.objectives,
                    {
                      title: '',
                      context: '',
                      caps: [],
                      krs: [],
                      prio: '',
                      deps: '',
                      deadline: '',
                      clarify: '',
                      goal: '',
                    },
                  ],
                })
              }
            >
              + Objective
            </button>
          )}
          <PiExport s={s} d={d} />
        </>
      )}
    </section>
  );
}
function piHtml(pi: string, os: PiObjective[], title: (id: string) => string) {
  return `<h1>PI ${escapeHtml(qLabel(pi))} — input scope</h1><table border="1" cellpadding="6" style="border-collapse:collapse"><thead><tr><th>#</th><th>Objective and solution context</th><th>Key results</th><th>Capabilities</th><th>Priority</th><th>Goal</th><th>Dependencies</th><th>Deadline</th><th>To clarify</th></tr></thead><tbody>${os.map((o, i) => `<tr><td>${i + 1}</td><td><b>${escapeHtml(o.title)}</b><br>${escapeHtml(o.context)}</td><td><ul>${o.krs.map(k => `<li>${escapeHtml(k.t)}</li>`).join('')}</ul></td><td><ul>${o.caps.map(c => `<li>${escapeHtml(title(c))}</li>`).join('')}</ul></td><td>${escapeHtml(o.prio)}</td><td>${escapeHtml(o.goal)}</td><td>${escapeHtml(o.deps)}</td><td>${escapeHtml(o.deadline)}</td><td>${escapeHtml(o.clarify)}</td></tr>`).join('')}</tbody></table>`;
}
const copyForConfluence = async (html: string) =>
  toast(
    (await copyHtml(html))
      ? 'Copied. Paste it into the Confluence page.'
      : 'The browser did not allow copying. Use the Word export instead.',
  );
const printPdf = (title: string, body: string) =>
  printHtml(title, body) || toast('The browser blocked the print window.');

/** PI picker, drafts, undo and save */
function PiToolbar({ s }: { s: PiScopeViewState }) {
  const { pi, setPi, d, undo, ro, ai, rules, redraft, back, save } = s;
  return (
    <div className="vrow">
      <label className="field inl">
        PI
        <select value={pi} onChange={e => setPi(e.target.value)}>
          {[-1, 0, 1, 2, 3]
            .map(n => qAdd(qNow(), n))
            .map(q => (
              <option key={q} value={q}>
                {qLabel(q)}
              </option>
            ))}
        </select>
      </label>
      {!ro && (
        <>
          <button type="button" className="btn sm" onClick={rules}>
            Draft from the roadmap
          </button>
          {aiReady() && (
            <>
              <button type="button" className="btn sm ai" onClick={() => ai()}>
                ✦ AI draft
              </button>
              {d && (
                <button type="button" className="btn sm ghost" onClick={redraft}>
                  ✦ Redraft…
                </button>
              )}
            </>
          )}
          <button type="button" className="btn sm ghost" disabled={!undo.length} onClick={back}>
            Undo
          </button>
          <span className="sp" />
          <button type="button" className="btn sm pri" disabled={!d} onClick={save}>
            Save
          </button>
        </>
      )}
    </div>
  );
}

/** roadmap items under no objective or under several */
function PiWarnings({ s }: { s: PiScopeViewState }) {
  const { d, none, many } = s;
  return (
    <>
      {d && (none.length > 0 || many.length > 0) && (
        <div className="warnline">
          {none.length > 0 && (
            <p>
              Under no objective:{' '}
              {none.map(c => (
                <button key={c.id} type="button" className="linkish" onClick={() => openCard(c.id)}>
                  {c.title}
                </button>
              ))}
            </p>
          )}
          {many.length > 0 && <p>Under several objectives: {many.map(c => c.title).join(', ')}</p>}
        </div>
      )}
    </>
  );
}

/** one editable objective with key results and capabilities */
function ObjectiveCard({ s, d, o, i }: { s: PiScopeViewState; d: Draft; o: PiObjective; i: number }) {
  const { ro, cards, goals, put, set } = s;
  return (
    <article key={i} className="piobj">
      <div className="vrow">
        <b>Objective {i + 1}</b>
        <span className="sp" />
        {!ro && (
          <button
            type="button"
            className="linkish"
            onClick={() => put({ ...d, objectives: d.objectives.filter((_, j) => j !== i) })}
          >
            Remove
          </button>
        )}
      </div>
      <label className="field">
        Title
        <input value={o.title} readOnly={ro} onChange={e => set(i, { title: e.target.value })} />
      </label>
      <label className="field">
        Solution context
        <textarea rows={3} value={o.context} readOnly={ro} onChange={e => set(i, { context: e.target.value })} />
      </label>
      <label className="field">
        Key results <span className="hint">one per line</span>
        <textarea
          rows={3}
          value={o.krs.map(k => k.t).join('\n')}
          readOnly={ro}
          onChange={e =>
            set(i, {
              krs: splitLines(e.target.value).map(t => ({
                t,
                status: o.krs.find(k => k.t === t)?.status || 'proposal',
              })),
            })
          }
        />
      </label>
      <div className="grid2">
        <label className="field">
          Priority
          <input value={o.prio} readOnly={ro} onChange={e => set(i, { prio: e.target.value })} />
        </label>
        <label className="field">
          Strategic goal
          <select value={o.goal} disabled={ro} onChange={e => set(i, { goal: e.target.value })}>
            <option value="">—</option>
            {goals.map(g => (
              <option key={g.id} value={g.id}>
                {g.id} {g.title}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Dependencies
          <input value={o.deps} readOnly={ro} onChange={e => set(i, { deps: e.target.value })} />
        </label>
        <label className="field">
          Deadline
          <input value={o.deadline} readOnly={ro} onChange={e => set(i, { deadline: e.target.value })} />
        </label>
      </div>
      <label className="field">
        To clarify
        <input value={o.clarify} readOnly={ro} onChange={e => set(i, { clarify: e.target.value })} />
      </label>
      <CapabilityPicker cards={cards} ro={ro} value={o.caps} onChange={caps => set(i, { caps })} />
    </article>
  );
}

/** exports for Confluence, Word and PDF */
function PiExport({ s, d }: { s: PiScopeViewState; d: Draft }) {
  const { pi, title } = s;
  return (
    <>
      <h2>Export</h2>
      <div className="vrow">
        <button type="button" className="btn sm" onClick={() => copyForConfluence(piHtml(pi, d.objectives, title))}>
          Copy for Confluence
        </button>
        <button
          type="button"
          className="btn sm"
          onClick={() =>
            downloadText(
              `PI-${pi}.doc`,
              htmlDocument(`PI ${qLabel(pi)}`, piHtml(pi, d.objectives, title)),
              'application/msword',
            )
          }
        >
          Word (.doc)
        </button>
        <button
          type="button"
          className="btn sm"
          onClick={() => printPdf(`PI ${qLabel(pi)}`, piHtml(pi, d.objectives, title))}
        >
          PDF (print)
        </button>
      </div>
    </>
  );
}

/** checkboxes for the roadmap items of the PI */
function CapabilityPicker({
  cards,
  ro,
  value,
  onChange,
}: {
  cards: Card[];
  ro: boolean;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset className="caps">
      <legend>Capabilities</legend>
      {cards.map(c => (
        <label key={c.id} className="chk">
          <input
            type="checkbox"
            disabled={ro}
            checked={value.includes(c.id)}
            onChange={e => onChange(e.target.checked ? [...value, c.id] : value.filter(x => x !== c.id))}
          />{' '}
          {c.title}
        </label>
      ))}
    </fieldset>
  );
}
