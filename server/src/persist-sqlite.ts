import { existsSync, readFileSync, renameSync, copyFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { LogEntry, TrashItem } from '@vantage/shared';
import type { Change, Data, Doc, Persistence, Unit } from './persistence.js';

const FEED_KEEP = 5000,
  LOG_MEMORY = 20000;

/** SQLite (Node's built-in node:sqlite, WAL mode). Every change set is one transaction that touches only the changed rows;
 *  the whole log and a durable change feed are kept, so clients resume after a restart. A data.json from an older
 *  version is imported on first start and kept as data.json.imported. */
export class SqlitePersistence implements Persistence {
  readonly kind = 'sqlite' as const;
  readonly file: string;
  private db: DatabaseSync;
  constructor(private dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = path.join(dir, 'vantage.db');
    this.db = new DatabaseSync(this.file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS records (col TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (col, id));
      CREATE TABLE IF NOT EXISTS log (n INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS trash (n INTEGER PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS versions (key TEXT PRIMARY KEY, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS changes (seq INTEGER PRIMARY KEY, data TEXT NOT NULL);
    `);
  }
  private rows<T>(sql: string): T[] {
    return this.db.prepare(sql).all() as T[];
  }
  load() {
    const metaRows = this.rows<{ k: string; v: string }>('SELECT k, v FROM meta');
    if (!metaRows.length) return this.importLegacy();
    const meta: Record<string, unknown> = {};
    metaRows.forEach(r => (meta[r.k] = JSON.parse(r.v)));
    const { __v, __seq, ...rest } = meta;
    const cols: Data['cols'] = {};
    for (const r of this.rows<{ col: string; id: string; data: string }>('SELECT col, id, data FROM records'))
      (cols[r.col] ||= {})[r.id] = JSON.parse(r.data) as Doc;
    const versions: Record<string, Doc[]> = {};
    for (const r of this.rows<{ key: string; data: string }>('SELECT key, data FROM versions'))
      versions[r.key] = JSON.parse(r.data);
    const data: Data = {
      v: Number(__v || 0),
      seq: Number(__seq || 0),
      cols,
      log: this.rows<{ data: string }>(
        `SELECT data FROM (SELECT n, data FROM log ORDER BY n DESC LIMIT ${LOG_MEMORY}) ORDER BY n`,
      ).map(r => JSON.parse(r.data) as LogEntry),
      trash: this.rows<{ data: string }>('SELECT data FROM trash ORDER BY n').map(r => JSON.parse(r.data) as TrashItem),
      meta: rest,
      versions,
    };
    const feed = this.rows<{ data: string }>(
      'SELECT data FROM (SELECT seq, data FROM changes ORDER BY seq DESC LIMIT 2000) ORDER BY seq',
    ).map(r => JSON.parse(r.data) as Change);
    return { data, feed };
  }
  /** first start after an upgrade from the JSON file */
  private importLegacy() {
    const json = path.join(this.dir, 'data.json');
    if (!existsSync(json)) return null;
    const data = JSON.parse(readFileSync(json, 'utf8')) as Data;
    this.replaceAll(data);
    renameSync(json, `${json}.imported`);
    return { data, feed: [] };
  }
  private tx(f: () => void) {
    this.db.exec('BEGIN');
    try {
      f();
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }
  private writeMeta(d: Data) {
    const put = this.db.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v');
    Object.entries({ ...d.meta, __v: d.v, __seq: d.seq }).forEach(([k, v]) => put.run(k, JSON.stringify(v ?? null)));
  }
  private writeTrash(d: Data) {
    this.db.exec('DELETE FROM trash');
    const ins = this.db.prepare('INSERT INTO trash (n, data) VALUES (?, ?)');
    d.trash.forEach((t, i) => ins.run(i, JSON.stringify(t)));
  }
  commit(d: Data, u: Unit) {
    this.tx(() => {
      const put = this.db.prepare(
        'INSERT INTO records (col, id, data) VALUES (?, ?, ?) ON CONFLICT(col, id) DO UPDATE SET data = excluded.data',
      );
      const del = this.db.prepare('DELETE FROM records WHERE col = ? AND id = ?');
      for (const key of u.recs) {
        const i = key.indexOf('/');
        const col = key.slice(0, i),
          id = key.slice(i + 1);
        const rec = d.cols[col]?.[id];
        if (rec) put.run(col, id, JSON.stringify(rec));
        else del.run(col, id);
      }
      const log = this.db.prepare('INSERT INTO log (data) VALUES (?)');
      u.log.forEach(e => log.run(JSON.stringify(e)));
      const ver = this.db.prepare(
        'INSERT INTO versions (key, data) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data',
      );
      u.versions.forEach(k => ver.run(k, JSON.stringify(d.versions?.[k] || [])));
      if (u.trash) this.writeTrash(d);
      const ch = this.db.prepare('INSERT OR REPLACE INTO changes (seq, data) VALUES (?, ?)');
      u.changes.forEach(c => ch.run(c.seq, JSON.stringify(c)));
      if (u.changes.length) this.db.prepare('DELETE FROM changes WHERE seq <= ?').run(d.seq - FEED_KEEP);
      this.writeMeta(d);
    });
  }
  replaceAll(d: Data, keepPrevious = false) {
    if (keepPrevious) {
      this.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
      copyFileSync(this.file, `${this.file}.before-migration-v${d.v}`);
    }
    this.tx(() => {
      for (const t of ['records', 'log', 'trash', 'versions', 'meta', 'changes']) this.db.exec(`DELETE FROM ${t}`);
      const put = this.db.prepare('INSERT INTO records (col, id, data) VALUES (?, ?, ?)');
      Object.entries(d.cols).forEach(([col, recs]) =>
        Object.entries(recs).forEach(([id, rec]) => put.run(col, id, JSON.stringify(rec))),
      );
      const log = this.db.prepare('INSERT INTO log (data) VALUES (?)');
      d.log.forEach(e => log.run(JSON.stringify(e)));
      const ver = this.db.prepare('INSERT INTO versions (key, data) VALUES (?, ?)');
      Object.entries(d.versions || {}).forEach(([k, v]) => ver.run(k, JSON.stringify(v)));
      this.writeTrash(d);
      this.writeMeta(d);
    });
  }
  fullLog() {
    return this.rows<{ data: string }>('SELECT data FROM log ORDER BY n').map(r => JSON.parse(r.data) as LogEntry);
  }
  close() {
    this.db.close();
  }
}
