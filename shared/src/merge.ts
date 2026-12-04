import type { Conflict, Patch } from './types.js';
/** Field-level three-way merge used by the server for every write.
 *  A field the other writer did not touch is applied; one they changed to the same value is fine;
 *  one they changed differently is a conflict, unless the client forces it after asking the person. */
export const same = (a: unknown, b: unknown): boolean => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
export function merge(
  current: Record<string, unknown>,
  p: Patch,
): { apply: Record<string, unknown>; conflicts: Conflict[] } {
  const apply: Record<string, unknown> = {};
  const conflicts: Conflict[] = [];
  for (const [f, mine] of Object.entries(p.set)) {
    const theirs = current[f],
      base = p.base[f];
    if ((current.rev as number) === p.baseRev || same(theirs, base) || same(theirs, mine) || p.force?.includes(f))
      apply[f] = mine;
    else conflicts.push({ field: f, base, theirs, mine });
  }
  return { apply, conflicts };
}
