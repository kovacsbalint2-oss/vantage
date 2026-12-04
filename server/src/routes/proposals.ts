import { type Card, type Proposal, type ProposalItem } from '@vantage/shared';
import { WriteError, type Store } from '../store.js';
import type { Ctx } from './context.js';

type Undo = { cardId: string; set: Record<string, unknown> };
type Op = {
  col: 'cards';
  id: string;
  action: 'move' | 'update';
  patch: {
    baseRev: number;
    base: Record<string, unknown>;
    set: Record<string, unknown>;
    reason: string;
    force: string[];
  };
};

/** one proposal item as a store operation, and what restores the item */
function itemOp(c: Card, i: ProposalItem, title: string): { op: Op; undo: Undo } {
  const reason = `${title}: ${i.reason}`;
  if (i.op === 'move')
    return {
      op: {
        col: 'cards',
        id: c.id,
        action: 'move',
        patch: { baseRev: c.rev, base: {}, set: { q: i.to }, reason, force: ['q'] },
      },
      undo: { cardId: c.id, set: { q: c.q } },
    };
  const [top, sub] = i.field.split('.');
  const fields = c as unknown as Record<string, unknown>; // a field op names its field by path, e.g. "spec.goal"
  const value = sub ? { ...(fields[top] as Record<string, unknown>), [sub]: i.to } : i.to;
  const ai = [...new Set([...(c.ai || []), i.field])];
  const aiPrev = { ...(c.aiPrev || {}), [i.field]: i.from };
  return {
    op: {
      col: 'cards',
      id: c.id,
      action: 'update',
      patch: { baseRev: c.rev, base: {}, set: { [top]: value, ai, aiPrev }, reason, force: [top, 'ai', 'aiPrev'] },
    },
    undo: { cardId: c.id, set: { [top]: fields[top] } },
  };
}

/** applies the selected items in one batch; returns how to undo them */
function apply(store: Store, p: Proposal, sel: number[] | undefined, by: string): Undo[] {
  const items = p.items.filter((i, k) => (sel ? sel.includes(k) : i.sel));
  const done = items.map(i => itemOp(store.need('cards', i.cardId), i, p.title));
  store.batch(
    done.map(d => d.op),
    by,
  );
  return done.map(d => d.undo);
}

/** restores the values the proposal changed, for the items that still exist */
function undo(store: Store, p: Proposal, by: string) {
  const ops: Op[] = (p.undo || [])
    .filter(u => store.get('cards', u.cardId))
    .map(u => {
      const c = store.need('cards', u.cardId);
      return {
        col: 'cards',
        id: u.cardId,
        action: 'update',
        patch: { baseRev: c.rev, base: {}, set: u.set, reason: `Undo: ${p.title}`, force: Object.keys(u.set) },
      };
    });
  store.batch(ops, by);
}

/** Proposals: larger changes wait for an admin; an applied proposal can be undone. */
export function registerProposals(ctx: Ctx) {
  const { app, store, writer } = ctx;
  app.post('/api/proposals/:id/:act', async r => {
    const { id, act } = r.params as { id: string; act: string };
    const by = writer(r, true);
    const p = store.need('proposals', id);
    const decide = (set: Record<string, unknown>) =>
      store.update(
        'proposals',
        id,
        {
          baseRev: p.rev,
          base: {},
          set: { ...set, decidedBy: by, decidedAt: new Date().toISOString() },
          force: Object.keys(set).concat(['decidedBy', 'decidedAt']),
        },
        by,
      );
    if (act === 'reject' || act === 'apply') {
      if (p.status !== 'pending') throw new WriteError(409, 'not pending');
      if (act === 'reject') return decide({ status: 'rejected' });
      return decide({ status: 'applied', undo: apply(store, p, (r.body as { sel?: number[] })?.sel, by) });
    }
    if (act === 'undo') {
      if (p.status !== 'applied' || !p.undo) throw new WriteError(409, 'not applied');
      undo(store, p, by);
      return decide({ status: 'undone' });
    }
    throw new WriteError(400, 'unknown action');
  });
}
