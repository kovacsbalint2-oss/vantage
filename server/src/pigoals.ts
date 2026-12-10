import type { Store } from './store.js';
import { WriteError } from './store.js';

/** an item serves one goal per PI: a write that would let two goals of the same PI claim an item is refused */
export function checkPiGoal(store: Store, id: string | undefined, next: { pi?: unknown; caps?: unknown }) {
  const cur = id ? store.get('pigoals', id) : undefined;
  const pi = String(next.pi ?? cur?.pi ?? '');
  const caps = (Array.isArray(next.caps) ? next.caps : cur?.caps || []) as string[];
  const taken = store
    .list('pigoals')
    .filter(g => g.id !== id && g.pi === pi)
    .flatMap(g => g.caps.filter(c => caps.includes(c)).map(c => ({ c, g })));
  if (taken.length) {
    const t = taken[0];
    const title = store.get('cards', t.c)?.title || t.c;
    throw new WriteError(409, `“${title}” already serves the goal “${t.g.title}” in this PI.`);
  }
}
