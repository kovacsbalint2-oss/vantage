import type { LogEntry, Rec, TrashItem } from '@vantage/shared';

export type Doc = Rec & Record<string, unknown>;
/** the whole workspace as the store holds it in memory */
export interface Data {
  /** schema version, see migrations.ts */
  v: number;
  seq: number;
  cols: Record<string, Record<string, Doc>>;
  log: LogEntry[];
  trash: TrashItem[];
  meta: Record<string, unknown>;
  versions?: Record<string, Doc[]>;
}
export interface Change {
  seq: number;
  col: string;
  id: string;
  deleted?: boolean;
  rec?: Doc;
}
/** what changed since the last write: written together, as one transaction */
export interface Unit {
  recs: Set<string>;
  log: LogEntry[];
  changes: Change[];
  versions: Set<string>;
  trash: boolean;
  meta: boolean;
}
export const emptyUnit = (): Unit => ({
  recs: new Set(),
  log: [],
  changes: [],
  versions: new Set(),
  trash: false,
  meta: false,
});

/** where the workspace is kept. The store holds everything in memory and hands each change set to the persistence. */
export interface Persistence {
  readonly kind: 'sqlite' | 'json';
  /** the stored workspace and the newest part of the change feed, or null when nothing is stored yet */
  load(): { data: Data; feed: Change[] } | null;
  commit(d: Data, u: Unit): void | Promise<void>;
  /** replace everything (restore, import, migration); `keepPrevious` keeps a copy of what was there */
  replaceAll(d: Data, keepPrevious?: boolean): void | Promise<void>;
  /** the whole log when the persistence keeps more than the store holds in memory */
  fullLog?(): LogEntry[];
  close?(): void;
}
