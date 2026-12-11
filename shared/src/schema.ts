import { z } from 'zod';
import { CONCEPT_STATUS, DECISION_STATUS, type Collection } from './types.js';

/** Runtime schemas of the stored records. The server checks every created, changed, restored and imported record against
 *  them, and the OpenAPI description is generated from them. They pin the shape of the fields that code relies on and
 *  allow extra fields, so older data and forward-compatible additions load. */

const str = z.string();
const strs = z.array(z.string());
const quarter = z.string().regex(/^\d\dQ[1-4]$/, 'a quarter like 27Q1');
const meta = {
  id: str.min(1),
  rev: z.number().int().positive(),
  createdAt: str,
  createdBy: str,
  updatedAt: str,
  updatedBy: str,
};
const rec = <T extends z.ZodRawShape>(shape: T) => z.looseObject({ ...meta, ...shape });

export const CardSchema = rec({
  kind: z.enum(['capability', 'moment', 'improvement']),
  title: str.min(1),
  q: quarter,
  lanes: strs,
  status: z.enum(['backlog', 'pre', 'discovery', 'ready', 'dev', 'done', 'blocked']),
  goal: str.optional(),
  concepts: strs.optional(),
  deliverables: strs.optional(),
  prereqs: strs.optional(),
  spec: z.looseObject({}).optional(),
});
export const StrategySchema = rec({
  vision: str,
  goals: z.array(z.looseObject({ id: str.min(1), title: str })),
  principles: strs,
  nonGoals: strs,
});
export const LaneSchema = rec({ name: str.min(1), order: z.number(), hint: str.optional(), group: str.optional() });
export const ConceptSchema = rec({
  title: str.min(1),
  status: z.enum(CONCEPT_STATUS),
  priority: z.number().optional(),
  elements: z
    .array(
      z.looseObject({
        id: str,
        name: str,
        caps: z.array(z.looseObject({ cardId: str, role: z.enum(['core', 'extension', 'condition']) })),
      }),
    )
    .optional(),
  deliverables: z.array(z.looseObject({ id: str, name: str })).optional(),
});
export const DecisionSchema = rec({
  title: str.min(1),
  status: z.enum(DECISION_STATUS),
  concepts: strs.optional(),
  cards: strs.optional(),
  want: str.optional(),
  last: str.optional(),
});
export const ProposalSchema = rec({
  title: str,
  items: z.array(z.looseObject({})),
  status: z.enum(['pending', 'applied', 'rejected', 'undone']),
});
export const GraphSchema = rec({
  nodes: z.array(z.looseObject({ id: str, label: str, x: z.number(), y: z.number() })),
  edges: z.array(z.looseObject({})),
});
export const SkillSchema = rec({
  title: str,
  text: str,
  examples: strs.optional(),
  feedback: z.array(z.looseObject({})).optional(),
});
export const PiScopeSchema = rec({ pi: quarter, objectives: z.array(z.looseObject({ title: str })) });
export const PiGoalSchema = rec({
  pi: quarter,
  order: z.number().optional(),
  title: str.min(1),
  context: str.optional(),
  priority: z.enum(['must', 'committed', 'out']),
  krs: strs,
  caps: strs,
  goal: str.optional(),
  deps: str.optional(),
  closed: z
    .object({ outcome: z.enum(['success', 'failed']), note: str, at: str, by: str })
    .optional()
    .nullable(),
});
export const PiSchema = rec({
  start: z.string().regex(/^\d{4}-\d\d-\d\d$/, 'a date like 2027-01-01'),
  end: z.string().regex(/^\d{4}-\d\d-\d\d$/, 'a date like 2027-03-31'),
  name: str.optional(),
});
export const ExtDepSchema = rec({
  name: str.min(1),
  cards: strs.optional(),
  concepts: strs.optional(),
  goals: strs.optional(),
  decisions: strs.optional(),
});
export const SettingSchema = rec({});

export const SCHEMAS: Record<Collection, z.ZodType> = {
  cards: CardSchema,
  lanes: LaneSchema,
  concepts: ConceptSchema,
  decisions: DecisionSchema,
  strategy: StrategySchema,
  proposals: ProposalSchema,
  graph: GraphSchema,
  skills: SkillSchema,
  piscopes: PiScopeSchema,
  pigoals: PiGoalSchema,
  pis: PiSchema,
  extdeps: ExtDepSchema,
  settings: SettingSchema,
};

/** null when the record fits its collection, otherwise a short human-readable reason */
export function checkRecord(col: Collection, rec: unknown): string | null {
  const r = SCHEMAS[col].safeParse(rec);
  if (r.success) return null;
  return r.error.issues
    .slice(0, 3)
    .map(i => `${i.path.join('.') || col}: ${i.message}`)
    .join('; ');
}
