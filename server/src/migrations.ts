import { COLLECTIONS } from '@vantage/shared';
import type { Data } from './persistence.js';

/** Numbered, forward-only migrations of the stored workspace. The store runs the missing ones on start, after a restore
 *  and after an import; the persistence keeps a copy of the data from before (see Persistence.replaceAll). Add a new
 *  step at the end, never change one that has shipped, and cover it with a test on data of the old shape. */
export const MIGRATIONS: { to: number; name: string; up: (d: Data) => void }[] = [
  {
    to: 1,
    name: 'baseline: every collection exists',
    up: d => COLLECTIONS.forEach(c => (d.cols[c] ||= {})),
  },
  {
    to: 2,
    name: 'PI goals: priority and closing fields are present',
    up: d =>
      Object.values(d.cols.pigoals || {}).forEach(g => {
        g.krs ||= [];
        g.caps ||= [];
        g.context ??= '';
        g.goal ??= '';
        g.deps ??= '';
        g.priority ||= 'committed';
      }),
  },
];
export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].to;

/** runs the steps the data has not had yet; returns their names */
export function migrate(d: Data): string[] {
  const done: string[] = [];
  d.v = Number(d.v || 0);
  for (const m of MIGRATIONS)
    if (d.v < m.to) {
      m.up(d);
      d.v = m.to;
      done.push(`${m.to}: ${m.name}`);
    }
  return done;
}
