import { useState } from 'react';
import type { Card } from '@vantage/shared';
import { api } from '../api';
import { aiFeedback, aiReady, runAi, show } from '../aiui';
import { openModal, toast, write } from '../ui';
import { openCard } from './CardDrawer';

type Spec = Card['spec'];
const F: [keyof Spec, string][] = [
  ['goal', 'Goal'],
  ['why', 'Why'],
  ['who', 'Who is it for'],
  ['scope', 'Scope'],
  ['ac', 'Acceptance criteria'],
  ['success', 'Success criteria'],
  ['out', 'Out of scope / to clarify'],
];
const get = (c: Card, path: string) =>
  path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], c);
/** writes AI content into a card: the field is marked as AI content and its previous value is kept for “Discard” */
export async function applyAi(c: Card, vals: Record<string, unknown>, why: string) {
  const spec = { ...c.spec };
  const aiPrev = { ...(c.aiPrev || {}) };
  const ai = new Set(c.ai || []);
  Object.entries(vals).forEach(([path, v]) => {
    const k = path.split('.')[1] as keyof Spec;
    if (!(path in aiPrev)) aiPrev[path] = get(c, path);
    (spec as Record<string, unknown>)[k] = v;
    ai.add(path);
  });
  return write(f => api.patch<Card>('cards', c.id, { spec, ai: [...ai], aiPrev }, why, f));
}
export function CardAi({ c }: { c: Card }) {
  if (!aiReady() || c.kind === 'moment') return null;
  return (
    <div className="aibar">
      <span className="kick">✦ AI</span>
      <button type="button" className="btn sm ai" onClick={() => writer(c)}>
        Capability writer
      </button>
      <button type="button" className="btn sm ghost" onClick={() => split(c)}>
        Split
      </button>
      <button type="button" className="btn sm ghost" onClick={() => legal(c)}>
        Legal assessment
      </button>
    </div>
  );
}
/** review marks: AI-written fields stay marked until a person accepts or discards them */
export function AiMarks({ c }: { c: Card }) {
  const marks = c.ai || [];
  if (!marks.length) return null;
  const ro = !api.canWrite;
  const done = (path: string, keep: boolean) => {
    const ai = marks.filter(x => x !== path);
    const aiPrev = { ...(c.aiPrev || {}) };
    const prev = aiPrev[path];
    delete aiPrev[path];
    const set: Partial<Card> = { ai, aiPrev };
    if (!keep) {
      const k = path.split('.')[1] as keyof Spec;
      set.spec = { ...c.spec, [k]: prev ?? (Array.isArray(c.spec[k]) ? [] : '') };
    }
    return write(f =>
      api.patch<Card>('cards', c.id, set, keep ? `AI content reviewed: ${path}` : `AI content discarded: ${path}`, f),
    );
  };
  return (
    <div className="aimarks">
      <b>AI-generated, to review ({marks.length})</b>
      <ul>
        {marks.map(p => (
          <li key={p}>
            <code>{p}</code>
            {!ro && (
              <>
                <button type="button" className="btn sm" onClick={() => done(p, true)}>
                  ✓ Reviewed, OK
                </button>
                <button type="button" className="btn sm ghost" onClick={() => done(p, false)}>
                  Discard
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
export function AiFieldBtn({ c, path, label }: { c: Card; path: string; label: string }) {
  if (!aiReady()) return null;
  const go = async (e: React.MouseEvent) => {
    e.preventDefault();
    const ins = await openModal<string>(close => (
      <form
        onSubmit={ev => {
          ev.preventDefault();
          close(String(new FormData(ev.currentTarget).get('i') || ''));
        }}
      >
        <h3>✦ Change “{label}”</h3>
        <label className="field">
          What should change?
          <textarea name="i" rows={3} autoFocus required placeholder="e.g. make it shorter and name the user role" />
        </label>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => close()}>
            Cancel
          </button>
          <button className="btn ai">Ask</button>
        </div>
      </form>
    ));
    if (!ins) return;
    const r = await runAi<{ value: unknown }>('field', { cardId: c.id, field: path, instruction: ins });
    if (!r) return;
    const ok = await openModal<boolean>(
      close => (
        <div>
          <h3>Proposal for “{label}”</h3>
          <div className="cmp">
            <div>
              <span className="kick">Now</span>
              <p className="pre">{show(get(c, path))}</p>
            </div>
            <div>
              <span className="kick">Proposed</span>
              <p className="pre">{show(r.value)}</p>
            </div>
          </div>
          <div className="acts">
            <button type="button" className="btn ghost" onClick={() => close(false)}>
              Discard
            </button>
            <button type="button" className="btn pri" onClick={() => close(true)}>
              Take over
            </button>
          </div>
        </div>
      ),
      true,
    );
    if (ok) await applyAi(c, { [path]: r.value }, `✦ ${label} changed: ${ins}`);
    else aiFeedback('field', ins);
  };
  return (
    <button type="button" className="aichg" onClick={go} aria-label={`Change ${label} with AI`}>
      ✦ Change
    </button>
  );
}
async function writer(c: Card) {
  const ins = await openModal<string>(close => (
    <form
      onSubmit={e => {
        e.preventDefault();
        close(String(new FormData(e.currentTarget).get('i') || ' '));
      }}
    >
      <h3>✦ Capability writer</h3>
      <p className="hint">
        The AI writes the specification from the card, the strategy and the team’s skill. You review each field before
        anything changes.
      </p>
      <label className="field">
        Instruction <span className="hint">optional</span>
        <textarea name="i" rows={3} />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button className="btn ai">Ask for a proposal</button>
      </div>
    </form>
  ));
  if (ins === undefined) return;
  const r = await runAi<{ fields: Partial<Spec>; strategy_check?: { aligned: boolean; note: string } }>(
    'capability_writer',
    { cardId: c.id, instruction: ins.trim() },
  );
  if (!r) return;
  const pick = await openModal<string[]>(close => <WriterReview c={c} r={r} onDone={close} />, true);
  if (pick?.length) {
    const vals: Record<string, unknown> = {};
    pick.forEach(k => {
      vals[`spec.${k}`] = r.fields[k as keyof Spec];
    });
    if (await applyAi(c, vals, '✦ Capability writer')) toast('Taken over. The fields stay marked until reviewed.');
  } else aiFeedback('capability_writer', c.title);
}
function WriterReview({
  c,
  r,
  onDone,
}: {
  c: Card;
  r: { fields: Partial<Spec>; strategy_check?: { aligned: boolean; note: string } };
  onDone: (v?: string[]) => void;
}) {
  const keys = F.filter(([k]) => r.fields[k] !== undefined);
  const [sel, setSel] = useState<string[]>(keys.map(([k]) => k));
  return (
    <div>
      <h3>✦ Proposal for “{c.title}”</h3>
      {r.strategy_check && !r.strategy_check.aligned && (
        <p className="warnline">Strategy check: {r.strategy_check.note}</p>
      )}
      {keys.map(([k, l]) => (
        <div key={k} className="cmprow">
          <label className="chk">
            <input
              type="checkbox"
              checked={sel.includes(k)}
              onChange={e => setSel(e.target.checked ? [...sel, k] : sel.filter(x => x !== k))}
            />{' '}
            <b>{l}</b>
          </label>
          <div className="cmp">
            <div>
              <span className="kick">Now</span>
              <p className="pre">{show(c.spec[k])}</p>
            </div>
            <div>
              <span className="kick">Proposed</span>
              <p className="pre">{show(r.fields[k])}</p>
            </div>
          </div>
        </div>
      ))}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone([])}>
          Discard all
        </button>
        <button type="button" className="btn pri" disabled={!sel.length} onClick={() => onDone(sel)}>
          Take over selected
        </button>
      </div>
    </div>
  );
}
async function split(c: Card) {
  const r = await runAi<{ parts: { title: string; why: string; scope: string[] }[] }>('splitter', { cardId: c.id });
  if (!r) return;
  const res = await openModal<{ parts: typeof r.parts; del: boolean }>(
    close => <SplitReview c={c} parts={r.parts} onDone={close} />,
    true,
  );
  if (!res) {
    aiFeedback('splitter', c.title);
    return;
  }
  const ok = await write(async () => {
    /* one transaction: every part is created, and the original removed, or nothing happens */
    const {
      id: _i,
      rev: _r,
      createdAt: _a,
      createdBy: _b,
      updatedAt: _u,
      updatedBy: _w,
      jira: _j,
      ai: _x,
      aiPrev: _y,
      ...rest
    } = c;
    const made = res.parts.map(() => `c${crypto.randomUUID().slice(0, 10)}`);
    await api.batch([
      ...res.parts.map((p, i) => ({
        op: 'create' as const,
        col: 'cards' as const,
        id: made[i],
        reason: `✦ Split from “${c.title}”`,
        data: {
          ...rest,
          title: p.title,
          status: 'backlog',
          prereqs: i ? [made[i - 1]] : c.prereqs,
          spec: { ...c.spec, scope: p.scope, why: p.why || c.spec.why, ac: [] },
          ai: ['spec.scope'],
          aiPrev: { 'spec.scope': [] },
        },
      })),
      ...(res.del
        ? [{ op: 'delete' as const, col: 'cards' as const, id: c.id, reason: `Split into ${made.length} parts` }]
        : []),
    ]);
    return made;
  });
  if (ok) {
    toast(`${ok.length} parts created. They inherit the concept, deliverables and lanes.`);
    openCard(ok[0]);
  }
}
function SplitReview({
  c,
  parts,
  onDone,
}: {
  c: Card;
  parts: { title: string; why: string; scope: string[] }[];
  onDone: (v?: { parts: typeof parts; del: boolean }) => void;
}) {
  const [ps, setPs] = useState(parts);
  const [del, setDel] = useState(false);
  return (
    <div>
      <h3>✦ Split “{c.title}”</h3>
      <p className="hint">
        Each part should deliver value on its own. Edit the names; each part builds on the previous one.
      </p>
      {ps.map((p, i) => (
        <div key={i} className="opt">
          <label className="field">
            Part {i + 1}
            <input
              value={p.title}
              onChange={e => setPs(ps.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))}
            />
          </label>
          <p className="hint">{p.why}</p>
          <ul>
            {p.scope.map(s => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      ))}
      <label className="chk">
        <input type="checkbox" checked={del} onChange={e => setDel(e.target.checked)} /> Move the original to the trash
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Discard
        </button>
        <button type="button" className="btn pri" onClick={() => onDone({ parts: ps, del })}>
          Create parts
        </button>
      </div>
    </div>
  );
}
async function legal(c: Card) {
  const r = await runAi<{
    suggested: 'red' | 'yellow' | null;
    why: string;
    gaps: string[];
    questions: string[];
    note?: string;
  }>('legal', { cardId: c.id });
  if (!r) return;
  const use = await openModal<boolean>(
    close => (
      <div>
        <h3>✦ Legal assessment — proposal</h3>
        {r.note && <p className="warnline">{r.note}</p>}
        <p>
          Suggested status: <b>{r.suggested || 'cannot be determined'}</b> — {r.why}
        </p>
        {r.gaps.length > 0 && (
          <>
            <h4>Gaps</h4>
            <ul>
              {r.gaps.map(g => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </>
        )}
        {r.questions.length > 0 && (
          <>
            <h4>Open questions</h4>
            <ul>
              {r.questions.map(g => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </>
        )}
        <p className="hint">Not a legal opinion. Green is never suggested; only a person sets it.</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => close(false)}>
            Discard
          </button>
          {r.suggested && (
            <button type="button" className="btn pri" onClick={() => close(true)}>
              Set {r.suggested} and add the gaps to the tasks
            </button>
          )}
        </div>
      </div>
    ),
    true,
  );
  if (use && r.suggested)
    await write(f =>
      api.patch<Card>(
        'cards',
        c.id,
        { legal: { ...c.legal, state: r.suggested!, tasks: [c.legal.tasks, ...r.gaps].filter(Boolean).join('\n') } },
        `Legal status set by a person after an AI proposal: ${r.why}`,
        f,
      ),
    );
  else if (use === false) aiFeedback('legal', c.title);
}
