import { promises as fs, existsSync, readFileSync, writeFileSync, renameSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import type { Data, Persistence } from './persistence.js';

/** One JSON file, rewritten atomically on every change set. Used by the browser sandbox and as STORAGE=json for small
 *  setups; production uses SQLite, which writes only what changed. */
export class JsonPersistence implements Persistence {
  readonly kind = 'json' as const;
  readonly file: string;
  constructor(dir: string) {
    this.file = path.join(dir, 'data.json');
  }
  load() {
    if (!existsSync(this.file)) return null;
    return { data: JSON.parse(readFileSync(this.file, 'utf8')) as Data, feed: [] };
  }
  async commit(d: Data) {
    const tmp = this.file + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(d));
    await fs.rename(tmp, this.file);
  }
  replaceAll(d: Data, keepPrevious = false) {
    if (keepPrevious && existsSync(this.file)) copyFileSync(this.file, `${this.file}.before-migration-v${d.v}`);
    writeFileSync(this.file + '.tmp', JSON.stringify(d));
    renameSync(this.file + '.tmp', this.file);
  }
}
