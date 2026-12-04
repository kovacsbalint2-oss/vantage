import { promises as fs, existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  COLLECTIONS,
  merge,
  same,
  type Collection,
  type CollectionTypes,
  type Conflict,
  type LogEntry,
  type Patch,
  type Rec,
  type TrashItem,
} from '@vantage/shared';

type Doc = Rec & Record<string, unknown>;
interface Data {
  v: 1;
  seq: number;
  cols: Record<string, Record<string, Doc>>;
  log: LogEntry[];
  trash: TrashItem[];
  meta: Record<string, unknown>;
  versions?: Record<string, Doc[]>;
}
const VERSIONED = new Set(['concepts', 'strategy']);
const VER_MAX = 40;
export interface Change {
  seq: number;
  col: string;
  id: string;
  deleted?: boolean;
  rec?: Doc;
}
export class WriteError extends Error {
  constructor(
    public status: number,
    msg: string,
    public conflicts?: Conflict[],
    public current?: Doc,
  ) {
    super(msg);
  }
}

const now = () => new Date().toISOString();
export const newId = (p = '') => p + randomBytes(6).toString('base64url');
const LOG_MAX = 20000,
  FEED_MAX = 2000;

/** JSON store on disk (DATA_DIR/data.json), written atomically. Every write is versioned (rev) and merged field by field;
 *  deletions go to the trash; every change lands in the log and in a change feed the clients poll. */
export class Store {
  private d: Data;
  private feed: Change[] = [];
  private saving: Promise<void> = Promise.resolve();
  private dirty = false;
  readonly file: string;
  readonly snapDir: string;
  constructor(readonly dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'data.json');
    this.snapDir = path.join(dir, 'snapshots');
    mkdirSync(this.snapDir, { recursive: true });
    this.d = existsSync(this.file)
      ? JSON.parse(readFileSync(this.file, 'utf8'))
      : { v: 1, seq: 0, cols: {}, log: [], trash: [], meta: {} };
    COLLECTIONS.forEach(c => {
      this.d.cols[c] = this.d.cols[c] || {};
    });
  }
  get seq() {
    return this.d.seq;
  }
  isEmpty() {
    return COLLECTIONS.every(c => !Object.keys(this.d.cols[c]).length);
  }
  all() {
    return { seq: this.d.seq, cols: this.d.cols, meta: this.d.meta };
  }
  /** full copy for export: records, log, trash and versions */
  dump() {
    return structuredClone({
      v: this.d.v,
      seq: this.d.seq,
      cols: this.d.cols,
      log: this.d.log,
      trash: this.d.trash,
      versions: this.d.versions || {},
    });
  }
  /** replaces everything with checked data; a snapshot of the current state is taken first, so the import can be undone */
  async importData(d: Pick<Data, 'cols' | 'log' | 'trash' | 'versions'>, by: string) {
    const name = `${now().replace(/[:.]/g, '-')}_import.json`;
    await fs.writeFile(path.join(this.snapDir, name), JSON.stringify({ v: 1, seq: 0, meta: { ...this.d.meta }, ...d }));
    await this.restoreSnapshot(name, by);
    return name;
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
  setMeta(k: string, v: unknown) {
    this.d.meta[k] = v;
    this.touch();
  }
  changes(since: number) {
    const first = this.feed[0]?.seq ?? this.d.seq + 1;
    return since + 1 < first ? null : this.feed.filter(c => c.seq > since);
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

  private emit(col: string, id: string, rec?: Doc) {
    this.d.seq++;
    this.feed.push({ seq: this.d.seq, col, id, deleted: !rec, rec });
    if (this.feed.length > FEED_MAX) this.feed.splice(0, this.feed.length - FEED_MAX);
  }
  private addLog(e: Omit<LogEntry, 'id' | 'at'>) {
    this.d.log.push({ id: newId('l'), at: now(), ...e });
    if (this.d.log.length > LOG_MAX) this.d.log.splice(0, this.d.log.length - LOG_MAX);
  }
  private touch() {
    this.dirty = true;
    this.saving = this.saving.then(() => this.flush());
  }
  private async flush() {
    if (!this.dirty) return;
    this.dirty = false;
    const tmp = this.file + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(this.d));
    await fs.rename(tmp, this.file);
  }
  async settle() {
    await this.saving;
  }
  private title(r: Record<string, unknown>) {
    return String(r.title ?? r.name ?? r.vision ?? r.id ?? '');
  }

  create(col: Collection, data: Record<string, unknown>, by: string, reason?: string, id?: string): Doc {
    const rid = id || newId(col[0]);
    if (this.d.cols[col][rid]) throw new WriteError(409, 'exists');
    const rec = { ...data, id: rid, rev: 1, createdAt: now(), createdBy: by, updatedAt: now(), updatedBy: by } as Doc;
    this.d.cols[col][rid] = rec;
    this.emit(col, rid, rec);
    this.addLog({ by, col, recId: rid, title: this.title(rec), action: 'create', reason });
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
    if (VERSIONED.has(col)) {
      const vs = ((this.d.versions ||= {})[`${col}/${id}`] ||= []);
      vs.push(cur);
      if (vs.length > VER_MAX) vs.splice(0, vs.length - VER_MAX);
    }
    this.d.cols[col][id] = rec;
    this.emit(col, id, rec);
    this.addLog({ by, col, recId: id, title: this.title(rec), action, changes, reason: p.reason });
    this.touch();
    return rec;
  }
  /** several writes that belong together (a move with its dependents); all or nothing */
  batch(ops: { col: Collection; id: string; patch: Patch; action?: LogEntry['action'] }[], by: string): Doc[] {
    const snap = JSON.stringify(this.d.cols),
      seq = this.d.seq,
      logN = this.d.log.length,
      feedN = this.feed.length;
    try {
      return ops.map(o => this.update(o.col, o.id, o.patch, by, o.action));
    } catch (e) {
      this.d.cols = JSON.parse(snap);
      this.d.seq = seq;
      this.d.log.length = logN;
      this.feed.length = feedN;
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
    this.emit(col, id);
    this.addLog({ by, col, recId: id, title: this.title(cur), action: 'delete', reason });
    this.touch();
  }
  restore(trashId: string, by: string): Doc {
    const i = this.d.trash.findIndex(t => t.id === trashId);
    if (i < 0) throw new WriteError(404, 'not in trash');
    const t = this.d.trash[i];
    const col = t.col as Collection;
    if (this.d.cols[col][t.rec.id]) throw new WriteError(409, 'a record with this id exists');
    const rec = { ...t.rec, rev: t.rec.rev + 1, updatedAt: now(), updatedBy: by } as Doc;
    this.d.cols[col][rec.id] = rec;
    this.d.trash.splice(i, 1);
    this.emit(col, rec.id, rec);
    this.addLog({ by, col, recId: rec.id, title: this.title(rec), action: 'restore' });
    this.touch();
    return rec;
  }
  purge(trashId: string) {
    const i = this.d.trash.findIndex(t => t.id === trashId);
    if (i < 0) throw new WriteError(404, 'not in trash');
    this.d.trash.splice(i, 1);
    this.touch();
  }

  /* snapshots: daily automatic, manual, and one before every restore */
  async snapshot(label: string) {
    await this.settle();
    const name = `${now().replace(/[:.]/g, '-')}_${label.replace(/[^a-z0-9-]/gi, '')}.json`;
    await fs.writeFile(path.join(this.snapDir, name), JSON.stringify(this.d));
    return name;
  }
  async snapshots() {
    return (await fs.readdir(this.snapDir))
      .filter(f => f.endsWith('.json'))
      .sort()
      .reverse();
  }
  async restoreSnapshot(name: string, by: string) {
    if (!/^[\w.-]+\.json$/.test(name)) throw new WriteError(400, 'bad name');
    const raw = await fs.readFile(path.join(this.snapDir, name), 'utf8');
    await this.snapshot('before-restore');
    const d = JSON.parse(raw) as Data;
    const seq = this.d.seq;
    this.d = d;
    this.d.seq = Math.max(seq, d.seq) + 1;
    COLLECTIONS.forEach(c => {
      this.d.cols[c] = this.d.cols[c] || {};
    });
    this.feed = [];
    this.addLog({ by, col: 'system', recId: '', title: name, action: 'system', reason: 'Snapshot restored' });
    this.touch();
  }
  async dailySnapshot() {
    const day = now().slice(0, 10);
    if (this.meta<string>('lastDaily') === day) return;
    this.setMeta('lastDaily', day);
    await this.snapshot('daily');
  }
}
