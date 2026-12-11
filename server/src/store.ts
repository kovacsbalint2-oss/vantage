import { promises as fs, mkdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  COLLECTIONS,
  merge,
  same,
  type Collection,
  type CollectionTypes,
  type LogEntry,
  type Patch,
} from '@vantage/shared';
import { JsonPersistence } from './persist-json.js';
import { migrate } from './migrations.js';
import { emptyUnit, type Change, type Data, type Doc, type Persistence, type Unit } from './persistence.js';
export { WriteError } from './errors.js';
export type { Change, Data, Doc } from './persistence.js';
import { WriteError } from './errors.js';

const VERSIONED = new Set(['concepts', 'strategy']);
const VER_MAX = 40;
const now = () => new Date().toISOString();
export const newId = (p = '') => p + randomBytes(6).toString('base64url');
/** what stays in memory; the SQLite store keeps the whole log on disk */
const LOG_MAX = 20000,
  FEED_MAX = 2000;

export type BatchOp =
  | { op?: 'update'; col: Collection; id: string; patch: Patch; action?: LogEntry['action'] }
  | { op: 'create'; col: Collection; id?: string; data: Record<string, unknown>; reason?: string }
  | { op: 'delete'; col: Collection; id: string; reason?: string };

export interface StoreOptions {
  /** where the data lives; JSON (one file) when not given */
  persistence?: Persistence;
  /** checks a record before it is stored; returns the reason it is refused, or null */
  validate?: (col: Collection, rec: Doc) => string | null;
  /** how many daily snapshots to keep (others: the 20 newest) */
  keepDaily?: number;
  /** a second place (another volume) that receives a copy of every snapshot */
  copyDir?: string;
  /** runs after every record write, inside the same transaction (links between records, see links.ts) */
  afterWrite?: (s: Store, col: Collection, rec: Doc | undefined, prev: Doc | undefined, by: string) => void;
}

/** The workspace. Records live in memory for fast reads; every change is versioned (rev), merged field by field, logged
 *  with its reason and published on a change feed, then written to the persistence layer as one unit (SQLite in
 *  production: only the changed rows; JSON for the browser sandbox). Deletions go to the trash. */
export class Store {
  private d: Data;
  private feed: Change[] = [];
  private saving: Promise<void> = Promise.resolve();
  private u: Unit = emptyUnit();
  private lastWrite = '';
  private writeError = '';
  private listeners = new Set<(c: Change) => void>();
  private snapping: Promise<unknown> = Promise.resolve();
  private closed = false;
  readonly snapDir: string;
  readonly persistence: Persistence;
  private validate?: StoreOptions['validate'];
  private afterWrite?: StoreOptions['afterWrite'];
  private inHook = false;
  private keepDaily: number;
  private copyDir: string;
  constructor(
    readonly dir: string,
    opts: StoreOptions = {},
  ) {
    mkdirSync(dir, { recursive: true });
    this.snapDir = path.join(dir, 'snapshots');
    mkdirSync(this.snapDir, { recursive: true });
    this.persistence = opts.persistence || new JsonPersistence(dir);
    this.validate = opts.validate;
    this.afterWrite = opts.afterWrite;
    this.keepDaily = opts.keepDaily ?? 30;
    this.copyDir = opts.copyDir || '';
    const loaded = this.persistence.load();
    this.d = loaded?.data || { v: 0, seq: 0, cols: {}, log: [], trash: [], meta: {} };
    this.feed = loaded?.feed || [];
    COLLECTIONS.forEach(c => {
      this.d.cols[c] = this.d.cols[c] || {};
    });
    const applied = migrate(this.d);
    if (applied.length && loaded) this.persistence.replaceAll(this.d, true);
    else if (applied.length) this.persistence.replaceAll(this.d);
  }

  /* ---------- reads ---------- */
  get seq() {
    return this.d.seq;
  }
  isEmpty() {
    return COLLECTIONS.every(c => !Object.keys(this.d.cols[c]).length);
  }
  all() {
    return { seq: this.d.seq, cols: this.d.cols, meta: this.d.meta };
  }
  /** full copy for export: records, the whole log, trash and versions */
  dump() {
    return structuredClone({
      schemaVersion: this.d.v,
      seq: this.d.seq,
      cols: this.d.cols,
      log: this.persistence.fullLog?.() || this.d.log,
      trash: this.d.trash,
      versions: this.d.versions || {},
    });
  }
  list<C extends Collection>(col: C): CollectionTypes[C][] {
    return Object.values(this.d.cols[col]) as unknown as CollectionTypes[C][];
  }
  get<C extends Collection>(col: C, id: string): CollectionTypes[C] | undefined {
    return this.d.cols[col][id] as unknown as CollectionTypes[C] | undefined;
  }
  /** the record, or a 404 for the caller */
  need<C extends Collection>(col: C, id: string): CollectionTypes[C] {
    const r = this.get(col, id);
    if (!r) throw new WriteError(404, `${col}/${id} not found`);
    return r;
  }
  meta<T>(k: string): T | undefined {
    return this.d.meta[k] as T | undefined;
  }
  changes(since: number) {
    const first = this.feed[0]?.seq ?? this.d.seq + 1;
    return since + 1 < first ? null : this.feed.filter(c => c.seq > since);
  }
  /** live changes for server-sent events; returns the unsubscribe function */
  subscribe(f: (c: Change) => void) {
    this.listeners.add(f);
    return () => this.listeners.delete(f);
  }
  logs(q: { col?: string; recId?: string; limit?: number } = {}) {
    let l = this.d.log;
    if (q.col) l = l.filter(e => e.col === q.col);
    if (q.recId) l = l.filter(e => e.recId === q.recId);
    return l.slice(-(q.limit || 500)).reverse();
  }
  trash() {
    return [...this.d.trash].reverse();
  }
  versions(col: Collection, id: string) {
    return [...((this.d.versions || {})[`${col}/${id}`] || [])].reverse();
  }
  /** readiness: data loaded and the last write reached the disk */
  health() {
    return {
      ok: !this.writeError,
      storage: this.persistence.kind,
      schema: this.d.v,
      seq: this.d.seq,
      pending: this.u.recs.size + this.u.log.length,
      lastWrite: this.lastWrite || undefined,
      error: this.writeError || undefined,
    };
  }

  /* ---------- writes ---------- */
  setMeta(k: string, v: unknown) {
    this.d.meta[k] = v;
    this.u.meta = true;
    this.touch();
  }
  private check(col: Collection, rec: Doc) {
    const why = this.validate?.(col, rec);
    if (why) throw new WriteError(422, `Invalid ${col} record: ${why}`);
  }
  private emit(col: string, id: string, rec?: Doc) {
    this.d.seq++;
    const c: Change = { seq: this.d.seq, col, id, deleted: !rec, rec };
    this.feed.push(c);
    if (this.feed.length > FEED_MAX) this.feed.splice(0, this.feed.length - FEED_MAX);
    this.u.recs.add(`${col}/${id}`);
    this.u.changes.push(c);
    this.listeners.forEach(f => f(c));
  }
  private addLog(e: Omit<LogEntry, 'id' | 'at'>) {
    const entry = { id: newId('l'), at: now(), ...e };
    this.d.log.push(entry);
    this.u.log.push(entry);
    if (this.d.log.length > LOG_MAX) this.d.log.splice(0, this.d.log.length - LOG_MAX);
  }
  /** the follow-up writes of a write; they never trigger follow-ups themselves */
  private follow(col: Collection, rec: Doc | undefined, prev: Doc | undefined, by: string) {
    if (!this.afterWrite || this.inHook) return;
    this.inHook = true;
    try {
      this.afterWrite(this, col, rec, prev, by);
    } finally {
      this.inHook = false;
    }
  }
  private touch() {
    this.saving = this.saving.then(() => this.flush());
  }
  private async flush() {
    const u = this.u;
    if (this.closed) return;
    if (!u.recs.size && !u.log.length && !u.trash && !u.meta && !u.versions.size) return;
    this.u = emptyUnit();
    try {
      await this.persistence.commit(this.d, u);
      this.lastWrite = now();
      this.writeError = '';
    } catch (e) {
      /* keep the unit so the next write retries it; readiness reports the failure */
      this.writeError = (e as Error).message;
      this.u = mergeUnits(u, this.u);
      console.error('[vantage] write failed:', e);
    }
  }
  async settle() {
    await this.saving;
  }
  /** waits for a running snapshot and the pending write, then releases the persistence */
  async close() {
    await this.snapping.catch(() => {});
    await this.settle();
    this.closed = true;
    this.persistence.close?.();
  }
  private title(r: Record<string, unknown>) {
    return String(r.title ?? r.name ?? r.vision ?? r.id ?? '');
  }

  create(col: Collection, data: Record<string, unknown>, by: string, reason?: string, id?: string): Doc {
    const rid = id || newId(col[0]);
    if (this.d.cols[col][rid]) throw new WriteError(409, 'exists');
    const rec = { ...data, id: rid, rev: 1, createdAt: now(), createdBy: by, updatedAt: now(), updatedBy: by } as Doc;
    this.check(col, rec);
    this.d.cols[col][rid] = rec;
    this.emit(col, rid, rec);
    this.addLog({ by, col, recId: rid, title: this.title(rec), action: 'create', reason });
    this.follow(col, rec, undefined, by);
    this.touch();
    return rec;
  }
  update(col: Collection, id: string, p: Patch, by: string, action: LogEntry['action'] = 'update'): Doc {
    const cur = this.d.cols[col][id];
    if (!cur) throw new WriteError(404, 'not found');
    for (const k of ['id', 'rev', 'createdAt', 'createdBy']) delete p.set[k];
    const { apply, conflicts } = merge(cur, p);
    if (conflicts.length) throw new WriteError(409, 'conflict', conflicts, cur);
    const changes = Object.entries(apply)
      .filter(([f, v]) => !same(cur[f], v))
      .map(([field, to]) => ({ field, from: cur[field], to }));
    if (!changes.length) return cur;
    const rec = { ...cur, ...apply, rev: cur.rev + 1, updatedAt: now(), updatedBy: by } as Doc;
    this.check(col, rec);
    if (VERSIONED.has(col)) {
      const key = `${col}/${id}`;
      const vs = ((this.d.versions ||= {})[key] ||= []);
      vs.push(cur);
      if (vs.length > VER_MAX) vs.splice(0, vs.length - VER_MAX);
      this.u.versions.add(key);
    }
    this.d.cols[col][id] = rec;
    this.emit(col, id, rec);
    this.addLog({ by, col, recId: id, title: this.title(rec), action, changes, reason: p.reason });
    this.follow(col, rec, cur, by);
    this.touch();
    return rec;
  }
  /** writes that belong together (a move with its dependents, a delete with its links, a split): all or nothing */
  batch(ops: BatchOp[], by: string): (Doc | null)[] {
    const before = {
      cols: JSON.stringify(this.d.cols),
      versions: JSON.stringify(this.d.versions || {}),
      trash: this.d.trash.length,
      seq: this.d.seq,
      log: this.d.log.length,
      feed: this.feed.length,
      uLog: this.u.log.length,
      uChanges: this.u.changes.length,
    };
    try {
      return ops.map(o => {
        if (o.op === 'create') return this.create(o.col, o.data, by, o.reason, o.id);
        if (o.op === 'delete') return (this.remove(o.col, o.id, by, o.reason), null);
        return this.update(o.col, o.id, o.patch, by, o.action);
      });
    } catch (e) {
      /* undo everything this batch did in memory; the records it touched are rewritten with their old values */
      this.d.cols = JSON.parse(before.cols);
      this.d.versions = JSON.parse(before.versions);
      this.d.trash.length = before.trash;
      this.d.seq = before.seq;
      this.d.log.length = before.log;
      this.feed.length = before.feed;
      this.u.log.length = before.uLog;
      this.u.changes.length = before.uChanges;
      this.u.trash = true;
      throw e;
    }
  }
  logSystem(by: string, title: string, reason: string) {
    this.addLog({ by, col: 'system', recId: '', title, action: 'system', reason });
    this.touch();
  }
  remove(col: Collection, id: string, by: string, reason?: string) {
    const cur = this.d.cols[col][id];
    if (!cur) throw new WriteError(404, 'not found');
    delete this.d.cols[col][id];
    this.d.trash.push({ id: newId('t'), col, rec: cur, at: now(), by });
    this.u.trash = true;
    this.emit(col, id);
    this.addLog({ by, col, recId: id, title: this.title(cur), action: 'delete', reason });
    this.follow(col, undefined, cur, by);
    this.touch();
  }
  restore(trashId: string, by: string): Doc {
    const i = this.d.trash.findIndex(t => t.id === trashId);
    if (i < 0) throw new WriteError(404, 'not in trash');
    const t = this.d.trash[i];
    const col = t.col as Collection;
    if (this.d.cols[col][t.rec.id]) throw new WriteError(409, 'a record with this id exists');
    const rec = { ...t.rec, rev: t.rec.rev + 1, updatedAt: now(), updatedBy: by } as Doc;
    this.check(col, rec);
    this.d.cols[col][rec.id] = rec;
    this.d.trash.splice(i, 1);
    this.u.trash = true;
    this.emit(col, rec.id, rec);
    this.addLog({ by, col, recId: rec.id, title: this.title(rec), action: 'restore' });
    this.touch();
    return rec;
  }
  purge(trashId: string) {
    const i = this.d.trash.findIndex(t => t.id === trashId);
    if (i < 0) throw new WriteError(404, 'not in trash');
    this.d.trash.splice(i, 1);
    this.u.trash = true;
    this.touch();
  }

  /* ---------- snapshots: twice a day, manual, and one before every restore, import and migration ----------
     gzip-compressed JSON (the export format), read back and checked after writing, copied to copyDir when set */
  snapshot(label: string): Promise<string> {
    const run = this.snapping.catch(() => {}).then(() => this.writeSnapshot(label));
    this.snapping = run;
    return run;
  }
  private async writeSnapshot(label: string) {
    await this.settle();
    const name = `${now().replace(/[:.]/g, '-')}_${label.replace(/[^a-z0-9-]/gi, '')}.json.gz`;
    const d = this.dump();
    const file = path.join(this.snapDir, name);
    await fs.writeFile(file, gzipSync(JSON.stringify(d)));
    const back = JSON.parse(gunzipSync(await fs.readFile(file)).toString('utf8')) as Data;
    const count = (x: Pick<Data, 'cols'>) => Object.values(x.cols).reduce((n, c) => n + Object.keys(c).length, 0);
    if (count(back) !== count(d) || back.seq !== d.seq) {
      await fs.unlink(file).catch(() => {});
      throw new Error(`snapshot ${name} did not read back intact`);
    }
    if (this.copyDir) {
      await fs.mkdir(this.copyDir, { recursive: true });
      await fs.copyFile(file, path.join(this.copyDir, name));
    }
    this.setMeta('lastSnapshot', { name, at: now(), records: count(d) });
    await this.prune();
    return name;
  }
  /** retention: the newest daily snapshots (keepDaily) and the 20 newest of every other kind */
  private async prune() {
    const all = await this.snapshots();
    const daily = all.filter(f => /_daily\.json(\.gz)?$/.test(f));
    const other = all.filter(f => !daily.includes(f));
    const drop = [...daily.slice(this.keepDaily), ...other.slice(20)];
    await Promise.all(drop.map(f => fs.unlink(path.join(this.snapDir, f)).catch(() => {})));
  }
  async snapshots() {
    return (await fs.readdir(this.snapDir))
      .filter(f => /\.json(\.gz)?$/.test(f))
      .sort()
      .reverse();
  }
  /** replaces everything with checked data; a snapshot of the current state is taken first, so the import can be undone */
  async importData(d: Pick<Data, 'cols' | 'log' | 'trash' | 'versions'> & { schemaVersion?: number }, by: string) {
    const name = `${now().replace(/[:.]/g, '-')}_import.json`;
    const { schemaVersion, ...rest } = d;
    await fs.writeFile(
      path.join(this.snapDir, name),
      JSON.stringify({ v: schemaVersion ?? 1, seq: 0, meta: { ...this.d.meta }, ...rest }),
    );
    await this.restoreSnapshot(name, by);
    return name;
  }
  async restoreSnapshot(name: string, by: string) {
    await this.snapping.catch(() => {});
    if (!/^[\w.-]+\.json(\.gz)?$/.test(name)) throw new WriteError(400, 'bad name');
    const buf = await fs.readFile(path.join(this.snapDir, name));
    const raw = name.endsWith('.gz') ? gunzipSync(buf).toString('utf8') : buf.toString('utf8');
    await this.writeSnapshot('before-restore');
    const d = JSON.parse(raw) as Data & { schemaVersion?: number };
    if (d.schemaVersion !== undefined) d.v = d.schemaVersion;
    delete d.schemaVersion;
    const seq = this.d.seq;
    d.meta ||= {};
    d.log ||= [];
    d.trash ||= [];
    COLLECTIONS.forEach(c => {
      d.cols[c] = d.cols[c] || {};
    });
    migrate(d);
    d.seq = Math.max(seq, d.seq || 0) + 1;
    this.d = d;
    this.feed = [];
    this.u = emptyUnit();
    await this.settle();
    await this.persistence.replaceAll(this.d);
    this.addLog({ by, col: 'system', recId: '', title: name, action: 'system', reason: 'Snapshot restored' });
    this.touch();
  }
  /** twice a day: one snapshot per half day (AM / PM, UTC) */
  async dailySnapshot() {
    const slot = now().slice(0, 10) + (new Date().getUTCHours() < 12 ? 'am' : 'pm');
    if (this.meta<string>('lastDaily') === slot) return;
    this.setMeta('lastDaily', slot);
    await this.snapshot('daily');
  }
}

function mergeUnits(a: Unit, b: Unit): Unit {
  return {
    recs: new Set([...a.recs, ...b.recs]),
    log: [...a.log, ...b.log],
    changes: [...a.changes, ...b.changes],
    versions: new Set([...a.versions, ...b.versions]),
    trash: a.trash || b.trash,
    meta: a.meta || b.meta,
  };
}
