import { checkRecord } from '@vantage/shared/schema';
import { COLLECTIONS } from '@vantage/shared';
import { SCHEMA_VERSION } from './migrations.js';
/** Export format and the checks an import must pass before it may replace the workspace. */
export const FORMAT = 'vantage-workspace';
export interface ImportReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  counts: Record<string, number>;
}
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
type Cols = Record<string, Record<string, Obj>>;
const arr = (v: unknown) => (Array.isArray(v) ? v : []);

/** format and version of the file */
function headerErrors(raw: Obj) {
  const errors: string[] = [];
  if (raw.format !== FORMAT) errors.push(`Not a Vantage export (format must be “${FORMAT}”).`);
  if (raw.v !== 1) errors.push(`Unsupported format version ${String(raw.v)}; this server reads version 1.`);
  if (typeof raw.schemaVersion === 'number' && raw.schemaVersion > SCHEMA_VERSION)
    errors.push(`The file comes from a newer Vantage (data schema ${raw.schemaVersion}); update this server first.`);
  if (!isObj(raw.cols)) errors.push('The “cols” object is missing.');
  return errors;
}

/** every collection must be known, every record an object with a matching id and a revision */
function recordErrors(c: (typeof COLLECTIONS)[number], id: string, rec: Obj): string[] {
  if (rec.id !== id) return [`${c}/${id}: the id inside the record differs (${String(rec.id)}).`];
  if (typeof rec.rev !== 'number') return [`${c}/${id}: missing revision number.`];
  const why = checkRecord(c, rec);
  return why ? [`${c}/${id}: ${why}`] : [];
}

function readCollections(cols: Obj, errors: string[]): Cols {
  Object.keys(cols)
    .filter(c => !(COLLECTIONS as readonly string[]).includes(c))
    .forEach(c => errors.push(`Unknown collection “${c}”.`));
  const out: Cols = {};
  for (const c of COLLECTIONS) {
    const col = cols[c] ?? {};
    out[c] = {};
    if (!isObj(col)) {
      errors.push(`Collection “${c}” must be an object of records.`);
      continue;
    }
    for (const [id, rec] of Object.entries(col)) {
      if (!isObj(rec)) errors.push(`${c}/${id}: not an object.`);
      else {
        errors.push(...recordErrors(c, id, rec));
        out[c][id] = rec;
      }
    }
  }
  return out;
}

/** broken links warn but never block — the integrity check shows them after the import too */
function linkWarnings(out: Cols) {
  const warnings: string[] = [];
  const missing = (c: string, ids: unknown) => arr(ids).filter(k => !(typeof k === 'string' && out[c]?.[k]));
  for (const card of Object.values(out.cards)) {
    missing('concepts', card.concepts).forEach(k =>
      warnings.push(`Item “${card.title}” links a missing concept (${k}).`),
    );
    missing('cards', card.prereqs).forEach(k =>
      warnings.push(`Item “${card.title}” depends on a missing item (${k}).`),
    );
  }
  for (const d of Object.values(out.decisions))
    missing('cards', d.cards).forEach(k => warnings.push(`Decision “${d.title}” links a missing item (${k}).`));
  for (const x of Object.values(out.extdeps))
    missing('cards', x.cards).forEach(k =>
      warnings.push(`External dependency “${x.name}” links a missing item (${k}).`),
    );
  if (!Object.keys(out.strategy).length)
    warnings.push('The file has no strategy; the AI guardrail will be empty until you write one.');
  return warnings.slice(0, 50);
}

export function checkImport(raw: unknown): ImportReport & {
  data?: { cols: Cols; log: unknown[]; trash: unknown[]; versions: Obj; schemaVersion: number };
} {
  if (!isObj(raw)) return { ok: false, errors: ['The file is not a JSON object.'], warnings: [], counts: {} };
  const errors = headerErrors(raw);
  if (!isObj(raw.cols)) return { ok: false, errors, warnings: [], counts: {} };
  const out = readCollections(raw.cols, errors);
  const counts = Object.fromEntries(Object.entries(out).map(([c, recs]) => [c, Object.keys(recs).length]));
  if (errors.length) return { ok: false, errors: errors.slice(0, 50), warnings: [], counts };
  return {
    ok: true,
    errors,
    warnings: linkWarnings(out),
    counts,
    data: {
      cols: out,
      log: arr(raw.log),
      trash: arr(raw.trash),
      versions: isObj(raw.versions) ? raw.versions : {},
      schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
    },
  };
}
