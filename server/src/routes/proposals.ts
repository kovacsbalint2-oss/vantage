import { type Proposal } from '@vantage/shared';
import { WriteError } from '../store.js';
import type { Ctx } from './context.js';

/** Proposals: larger changes wait for an admin; an applied proposal can be undone. */
export function registerProposals(ctx: Ctx) {
  const { app, store, writer } = ctx;
  /* proposals: larger changes wait for an admin; an applied proposal can be undone */
  app.post('/api/proposals/:id/:act', async r => {
    const { id, act } = r.params as { id: string; act: string };
    const by = writer(r, true);
    const p = store.get('proposals', id) as (Proposal & Record<string, unknown>) | undefined;
    if (!p) throw new WriteError(404, 'not found');
    const pset = (set: Record<string, unknown>) =>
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
    if (act === 'reject') {
      if (p.status !== 'pending') throw new WriteError(409, 'not pending');
      return pset({ status: 'rejected' });
    }
    if (act === 'apply') {
      if (p.status !== 'pending') throw new WriteError(409, 'not pending');
      const sel = (r.body as { sel?: number[] })?.sel;
      const items = p.items.filter((i, k) => (sel ? sel.includes(k) : i.sel));
      const undo: { cardId: string; set: Record<string, unknown> }[] = [];
      store.batch(
        items.map(i => {
          const c = store.get('cards', i.cardId);
          if (!c) throw new WriteError(404, `item ${i.cardId} no longer exists`);
          if (i.op === 'move') {
            undo.push({ cardId: i.cardId, set: { q: c.q } });
            return {
              col: 'cards' as const,
              id: i.cardId,
              action: 'move' as const,
              patch: { baseRev: c.rev, base: {}, set: { q: i.to }, reason: `${p.title}: ${i.reason}`, force: ['q'] },
            };
          }
          const [top, sub] = i.field.split('.');
          const fields = c as unknown as Record<string, unknown>; // a field op names its field by path, e.g. "spec.goal"
          const value = sub ? { ...(fields[top] as Record<string, unknown>), [sub]: i.to } : i.to;
          undo.push({ cardId: i.cardId, set: { [top]: fields[top] } });
          const ai = [...new Set([...(c.ai || []), i.field])],
            aiPrev = { ...(c.aiPrev || {}), [i.field]: i.from };
          return {
            col: 'cards' as const,
            id: i.cardId,
            action: 'update' as const,
            patch: {
              baseRev: c.rev,
              base: {},
              set: { [top]: value, ai, aiPrev },
              reason: `${p.title}: ${i.reason}`,
              force: [top, 'ai', 'aiPrev'],
            },
          };
        }),
        by,
      );
      return pset({ status: 'applied', undo });
    }
    if (act === 'undo') {
      if (p.status !== 'applied' || !p.undo) throw new WriteError(409, 'not applied');
      store.batch(
        p.undo
          .filter(u => store.get('cards', u.cardId))
          .map(u => {
            const c = store.get('cards', u.cardId)!;
            return {
              col: 'cards' as const,
              id: u.cardId,
              action: 'update' as const,
              patch: { baseRev: c.rev, base: {}, set: u.set, reason: `Undo: ${p.title}`, force: Object.keys(u.set) },
            };
          }),
        by,
      );
      return pset({ status: 'undone' });
    }
    throw new WriteError(400, 'unknown action');
  });
}
