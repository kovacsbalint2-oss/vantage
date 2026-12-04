import { cleanScreens, isQ, type AiTask, type ProposalItem } from '@vantage/shared';
import { WriteError, type Store } from './store.js';

/** Server-side guards on AI answers, per task: they validate, clean or turn the answer into a proposal.
 *  Nothing here changes planning data directly; the exposure proposal is stored next to the person's own value. */
type Answer = Record<string, unknown>;
type Env = { store: Store; p: Record<string, string>; by: string };

function exposure(out: Answer, { store, p, by }: Env) {
  if (!['high', 'mid', 'low'].includes(String(out.level)))
    throw new WriteError(502, 'The AI gave no usable exposure level.');
  const x = store.need('extdeps', p.extId);
  store.update(
    'extdeps',
    p.extId,
    {
      baseRev: x.rev,
      base: { aiExposure: x.aiExposure },
      set: { aiExposure: { level: out.level, why: String(out.why || '') } },
      reason: 'AI exposure proposal (not applied)',
    },
    by,
  );
  return out;
}

function mockup(out: Answer) {
  return { ...out, screens: cleanScreens(out.screens) };
}

/** green is a human decision: an AI "green" is dropped with a note */
function legal(out: Answer) {
  if (out.suggested !== 'green') return out;
  return {
    ...out,
    suggested: null,
    note: 'The AI suggested green; the system does not accept that — only a person sets green.',
  };
}

type Change = { cardId: string; field: string; value: unknown; why: string };
const UPDATABLE = new Set(['q', 'spec.goal', 'spec.scope', 'spec.ac', 'spec.out']);
const valueAt = (obj: unknown, path: string) => path.split('.').reduce<unknown>((o, k) => (o as Answer)?.[k], obj);

/** proposed roadmap changes after a decision become one pending proposal; unknown items and fields are dropped */
function decisionUpdate(out: Answer, { store, p, by }: Env) {
  const d = store.need('decisions', p.decisionId);
  const changes = ((out.changes as Change[]) || []).filter(
    x => store.get('cards', x.cardId) && UPDATABLE.has(x.field) && (x.field !== 'q' || isQ(x.value)),
  );
  const items: ProposalItem[] = changes.map(x => {
    const c = store.need('cards', x.cardId);
    if (x.field === 'q')
      return { op: 'move', cardId: x.cardId, from: c.q, to: String(x.value), reason: x.why, sel: true };
    return {
      op: 'field',
      cardId: x.cardId,
      field: x.field,
      from: valueAt(c, x.field),
      to: x.value,
      reason: x.why,
      sel: true,
    };
  });
  if (!items.length)
    return { summary: out.summary, proposal: null, note: 'The decision does not need a roadmap update.' };
  const proposal = store.create(
    'proposals',
    {
      title: `After the decision “${d.title}”`,
      summary: String(out.summary || ''),
      source: `decision:${d.id}`,
      status: 'pending',
      items,
    },
    by,
    'AI proposal after a decision',
  );
  return { summary: out.summary, proposal };
}

export const AFTER: Partial<Record<AiTask, (out: Answer, env: Env) => unknown>> = {
  exposure,
  mockup,
  legal,
  decision_update: decisionUpdate,
};
