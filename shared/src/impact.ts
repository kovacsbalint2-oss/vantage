import type { Card, Quarter } from './types.js';
import { qIdx, qOf } from './quarters.js';
/** Impact of moving cards: dependents that would start before (or in the same quarter as) a moved prerequisite.
 *  Returns proposed shifts; the caller lets the person pick which to apply. Moments paired with a moved card follow it. */
export interface Shift {
  id: string;
  title: string;
  from: Quarter;
  to: Quarter;
  reason: string;
  depth: number;
  kind: 'dependent' | 'paired';
}
export function impactOf(
  cards: Map<string, Card>,
  moves: { id: string; to: Quarter }[],
  horizon?: [Quarter, Quarter],
): Shift[] {
  const pos = new Map<string, Quarter>();
  cards.forEach((c, id) => pos.set(id, c.q));
  moves.forEach(m => pos.set(m.id, m.to));
  const out: Shift[] = [];
  const seen = new Set(moves.map(m => m.id));
  const queue = moves.map(m => ({ id: m.id, depth: 0 }));
  while (queue.length) {
    const { id, depth } = queue.shift()!;
    const q = pos.get(id)!;
    cards.forEach(c => {
      if (seen.has(c.id)) return;
      if (c.kind === 'moment' && c.pair?.type === 'card' && c.pair.id === id && c.q !== q) {
        seen.add(c.id);
        pos.set(c.id, q);
        out.push({
          id: c.id,
          title: c.title,
          from: c.q,
          to: q,
          reason: `moves with “${cards.get(id)?.title}”`,
          depth: depth + 1,
          kind: 'paired',
        });
        return;
      }
      if (!c.prereqs.includes(id) || c.status === 'done') return;
      if (qIdx(pos.get(c.id)!) > qIdx(q)) return;
      let to = qOf(qIdx(q) + 1);
      if (horizon && qIdx(to) > qIdx(horizon[1])) to = horizon[1];
      seen.add(c.id);
      pos.set(c.id, to);
      out.push({
        id: c.id,
        title: c.title,
        from: c.q,
        to,
        reason: `depends on “${cards.get(id)?.title}”`,
        depth: depth + 1,
        kind: 'dependent',
      });
      queue.push({ id: c.id, depth: depth + 1 });
    });
  }
  return out;
}
/** Dependency warning on a card: a prerequisite is planned in the same or a later quarter. */
export const lateDeps = (cards: Map<string, Card>, c: Card): Card[] =>
  c.prereqs.map(id => cards.get(id)).filter((p): p is Card => !!p && p.status !== 'done' && qIdx(p.q) >= qIdx(c.q));
