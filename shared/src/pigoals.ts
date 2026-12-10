import type { Card, PiGoal, PiPriority } from './types.js';

/** PI goals: the pure rules behind the PI goals view, shared by the client, the server and the tests. */

/** the goals of one PI, in their order */
export function piGoalsOf(goals: Iterable<PiGoal>, pi: string): PiGoal[] {
  return [...goals]
    .filter(g => g.pi === pi)
    .sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
}

/** the roadmap items planned for the PI (moments are not capabilities) */
export function piItems(cards: Iterable<Card>, pi: string): Card[] {
  return [...cards].filter(c => c.q === pi && c.kind !== 'moment');
}

/** done / total of the goal's items that still exist */
export function goalProgress(g: PiGoal, cards: Map<string, Card>) {
  const cs = g.caps.map(id => cards.get(id)).filter((c): c is Card => !!c);
  return { done: cs.filter(c => c.status === 'done').length, total: cs.length };
}

/** items of the PI that no goal of that PI claims */
export function unassignedItems(goals: PiGoal[], cards: Iterable<Card>, pi: string): Card[] {
  const used = new Set(goals.flatMap(g => g.caps));
  return piItems(cards, pi).filter(c => !used.has(c.id));
}

/** items claimed by more than one goal of the PI: an item serves one goal */
export function doubleClaimed(goals: PiGoal[]): string[] {
  const seen = new Map<string, number>();
  goals.forEach(g => new Set(g.caps).forEach(id => seen.set(id, (seen.get(id) || 0) + 1)));
  return [...seen].filter(([, n]) => n > 1).map(([id]) => id);
}

/** headline numbers of a PI; every item counts once even if two goals name it */
export function piStats(goals: PiGoal[], cards: Map<string, Card>) {
  const ids = [...new Set(goals.flatMap(g => g.caps))].filter(id => cards.has(id));
  const by = (p: PiPriority) => goals.filter(g => g.priority === p).length;
  return {
    goals: goals.length,
    krs: goals.reduce((n, g) => n + g.krs.filter(Boolean).length, 0),
    items: ids.length,
    done: ids.filter(id => cards.get(id)!.status === 'done').length,
    closed: goals.filter(g => g.closed).length,
    success: goals.filter(g => g.closed?.outcome === 'success').length,
    failed: goals.filter(g => g.closed?.outcome === 'failed').length,
    must: by('must'),
    committed: by('committed'),
    out: by('out'),
  };
}
