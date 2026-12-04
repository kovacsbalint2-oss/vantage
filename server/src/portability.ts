import { COLLECTIONS } from '@vantage/shared';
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
export function checkImport(raw: unknown): ImportReport & {
  data?: { cols: Record<string, Record<string, Obj>>; log: unknown[]; trash: unknown[]; versions: Obj };
} {
  const errors: string[] = [],
    warnings: string[] = [],
    counts: Record<string, number> = {};
  if (!isObj(raw)) return { ok: false, errors: ['The file is not a JSON object.'], warnings, counts };
  if (raw.format !== FORMAT) errors.push(`Not a Vantage export (format must be “${FORMAT}”).`);
  if (raw.v !== 1) errors.push(`Unsupported format version ${String(raw.v)}; this server reads version 1.`);
  const cols = raw.cols;
  if (!isObj(cols)) {
    errors.push('The “cols” object is missing.');
    return { ok: false, errors, warnings, counts };
  }
  Object.keys(cols)
    .filter(c => !(COLLECTIONS as readonly string[]).includes(c))
    .forEach(c => errors.push(`Unknown collection “${c}”.`));
  const out: Record<string, Record<string, Obj>> = {};
  for (const c of COLLECTIONS) {
    const col = cols[c] ?? {};
    if (!isObj(col)) {
      errors.push(`Collection “${c}” must be an object of records.`);
      continue;
    }
    out[c] = {};
    for (const [id, rec] of Object.entries(col)) {
      if (!isObj(rec)) {
        errors.push(`${c}/${id}: not an object.`);
        continue;
      }
      if (rec.id !== id) errors.push(`${c}/${id}: the id inside the record differs (${String(rec.id)}).`);
      if (typeof rec.rev !== 'number') errors.push(`${c}/${id}: missing revision number.`);
      out[c][id] = rec;
    }
    counts[c] = Object.keys(out[c]).length;
  }
  if (errors.length) return { ok: false, errors: errors.slice(0, 50), warnings, counts };
  // references: warn, never block — the integrity check shows them after the import too
  const has = (c: string, id: unknown) => typeof id === 'string' && !!out[c]?.[id];
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  for (const card of Object.values(out.cards)) {
    arr(card.concepts)
      .filter(k => !has('concepts', k))
      .forEach(k => warnings.push(`Item “${card.title}” links a missing concept (${k}).`));
    arr(card.prereqs)
      .filter(k => !has('cards', k))
      .forEach(k => warnings.push(`Item “${card.title}” depends on a missing item (${k}).`));
  }
  for (const d of Object.values(out.decisions))
    arr(d.cards)
      .filter(k => !has('cards', k))
      .forEach(k => warnings.push(`Decision “${d.title}” links a missing item (${k}).`));
  for (const x of Object.values(out.extdeps))
    arr(x.cards)
      .filter(k => !has('cards', k))
      .forEach(k => warnings.push(`External dependency “${x.name}” links a missing item (${k}).`));
  if (!Object.keys(out.strategy).length)
    warnings.push('The file has no strategy; the AI guardrail will be empty until you write one.');
  return {
    ok: true,
    errors,
    warnings: warnings.slice(0, 50),
    counts,
    data: { cols: out, log: arr(raw.log), trash: arr(raw.trash), versions: isObj(raw.versions) ? raw.versions : {} },
  };
}
