/** Domain model shared by server and web. Every stored record carries id, rev and audit fields. */
export type Role = 'reader' | 'editor' | 'admin';
export type Quarter = string; // "27Q1"
export type CardStatus = 'backlog' | 'pre' | 'discovery' | 'ready' | 'dev' | 'done' | 'blocked';
export const STATUS: { id: CardStatus; label: string }[] = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'pre', label: 'Pre-discovery' },
  { id: 'discovery', label: 'Discovery' },
  { id: 'ready', label: 'Ready' },
  { id: 'dev', label: 'Development' },
  { id: 'done', label: 'Done' },
  { id: 'blocked', label: 'Blocked' },
];
export type LegalState = '' | 'red' | 'yellow' | 'green';

export interface Rec {
  id: string;
  rev: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/** kind: capability (roadmap unit), moment (marketable moment: what a customer experiences), improvement (service improvement) */
export interface Card extends Rec {
  kind: 'capability' | 'moment' | 'improvement';
  title: string;
  q: Quarter;
  lanes: string[];
  status: CardStatus;
  blockedReason?: string;
  goal?: string;
  concepts: string[];
  deliverables: string[];
  spec: {
    goal: string;
    why: string;
    who: string;
    scope: string[];
    ac: string[];
    success: string[];
    out: string[];
    notes: string;
  };
  legal: { state: LegalState; changes: string; tasks: string; owner: string; due: string; next: string };
  prereqs: string[]; // ids of cards this one depends on
  pair?: { type: 'card' | 'concept'; id: string }; // moments: shifts together with its pair
  exception?: { reason: string; by: string; at: string }; // kept off strategy on purpose
  outcome?: string; // moments/improvements: "What do we achieve?"
  expedited?: boolean;
  review?: { flagged: boolean; reason?: string; by?: string; at?: string };
  /** Jira link: base = what both sides agreed at the last sync; links = prerequisite keys already linked as “Blocks”; conflict = both sides changed the title */
  jira?: {
    key: string;
    syncedAt?: string;
    base?: { title: string; cat: string };
    links?: string[];
    conflict?: { vantage: string; jira: string; at: string };
  };
  ai?: string[]; // fields filled by AI, awaiting review (e.g. 'spec.goal')
  aiPrev?: Record<string, unknown>; // value before the AI change, restored by “Discard”
  order?: number;
}
export interface Goal {
  id: string;
  title: string;
  outcome: string;
  measure: string;
  target?: string;
  by?: string;
}
export interface Strategy extends Rec {
  vision: string;
  goals: Goal[];
  principles: string[];
  nonGoals: string[];
}
export interface Lane extends Rec {
  name: string;
  hint: string;
  order: number;
  group?: string;
}
export const CONCEPT_STATUS = ['Drafted', 'Prepared', 'Reviewed', 'Accepted'] as const;
export type ConceptStatus = (typeof CONCEPT_STATUS)[number];
export interface Kpi {
  name: string;
  what: string;
  base: string;
  target: string;
}
export interface Element {
  id: string;
  name: string;
  desc: string;
  caps: { cardId: string; role: 'core' | 'extension' | 'condition' }[];
}
export type DeliverableType = 'preparation' | 'first-release' | 'extension' | 'live' | 'conditional';
export interface Deliverable {
  id: string;
  name: string;
  type: DeliverableType | '';
  content: string;
  exit: string;
  deps: string;
  plannedQ?: string;
}
export interface Question {
  id: string;
  q: string;
  impact: string;
  decision: string;
  state: 'open' | 'answered';
}
export interface Concept extends Rec {
  title: string;
  status: ConceptStatus;
  statusBy?: string;
  statusAt?: string;
  priority: number;
  summary: { pill: string; problem: string; goal: string; why: string; value: string };
  kpis: Kpi[];
  vision: string;
  elements: Element[];
  flow: string[];
  notDoing: string[];
  deliverables: Deliverable[];
  followOns: { id: string; title: string; desc: string; value: string; prereq: string }[];
  external: string[];
  legal: { state: LegalState; notes: string };
  questions: Question[];
  onepager?: OnePager;
  mockups?: Mockup[];
}
/** one-page summary of a concept: six boxes with short bullets; AI or rule-based, marked until reviewed */
export interface OnePager {
  title: string;
  meta: string;
  stats: { k: string; v: string; src?: string }[];
  boxes: { h: string; items: string[] }[];
  engine: 'rules' | 'ai';
  ai: boolean;
  at: string;
}
/** a screen sketch for a concept element or a capability; drawn from a block list, never an image */
export type MockBlock = {
  t: 'title' | 'text' | 'button' | 'input' | 'list' | 'card' | 'tabs' | 'notice' | 'image';
  text?: string;
  items?: string[];
};
export interface MockScreen {
  title: string;
  blocks: MockBlock[];
}
export interface Mockup {
  id: string;
  target: { type: 'element' | 'card'; id: string };
  platform: 'mobile' | 'web';
  screens: MockScreen[];
  note: string;
  engine: 'rules' | 'ai';
  ai: boolean;
  at: string;
  by: string;
  color: boolean;
}
/** workspace settings (collection 'settings'): design system for mockups, one-pager box titles */
export interface DesignSystem extends Rec {
  name: string;
  brand: string;
  text: string;
  colors: Partial<Record<'primary' | 'background' | 'text' | 'muted' | 'line' | 'surface', string>>;
  font: string;
  radius: string;
  nav: string[];
  menu: string[];
}
export interface OnePagerTemplate extends Rec {
  boxes: string[];
}
export const EXT_TYPES = ['Development', 'Decision', 'Service / data', 'Contract', 'Other'] as const;
export type Exposure = '' | 'high' | 'mid' | 'low';
/** a dependency on another organisation; exposure is a human decision with a reason, the AI only proposes */
export interface ExtDep extends Rec {
  name: string;
  org: string;
  type: string;
  desc: string;
  due: string;
  status: string;
  exposure: Exposure;
  exposureWhy: string;
  aiExposure?: { level: Exposure; why: string };
  cards: string[];
  concepts: string[];
  goals: string[];
  decisions: string[];
  contact: string;
  evidence: string;
}
export const DECISION_STATUS = [
  'Planned',
  'In preparation',
  'Awaiting decision',
  'Accepted',
  'Rejected',
  'Obsolete',
] as const;
export type DecisionStatus = (typeof DECISION_STATUS)[number];
export interface Decision extends Rec {
  title: string;
  subject: string;
  rationale: string;
  status: DecisionStatus;
  maker: string;
  preparer: string;
  proposal: string;
  want: string;
  last?: string;
  consequence: string;
  mitigation: string;
  impact: string;
  legal: LegalState;
  concepts: string[];
  cards: string[];
  goals: string[];
  prep?: { context: string; situation: string; options: { text: string; pro: string; con: string }[] };
  decided?: { text: string; option: string; at: string; by: string };
}
export type ProposalItem =
  | { op: 'move'; cardId: string; from: Quarter; to: Quarter; reason: string; sel: boolean }
  | { op: 'field'; cardId: string; field: string; from: unknown; to: unknown; reason: string; sel: boolean };
export interface Proposal extends Rec {
  title: string;
  summary: string;
  source: string;
  items: ProposalItem[];
  status: 'pending' | 'applied' | 'rejected' | 'undone';
  decidedBy?: string;
  decidedAt?: string;
  undo?: { cardId: string; set: Record<string, unknown> }[];
}
export interface GraphNode {
  id: string;
  ref?: { type: 'concept' | 'card'; id: string };
  label: string;
  x: number;
  y: number;
  kind: 'concept' | 'external' | 'note';
}
export interface GraphEdge {
  id: string;
  a: string;
  b: string;
  kind: 'prerequisite' | 'related';
  label: string;
}
export interface Graph extends Rec {
  nodes: GraphNode[];
  edges: GraphEdge[];
}
export interface LogEntry {
  id: string;
  at: string;
  by: string;
  col: string;
  recId: string;
  title: string;
  action: 'create' | 'update' | 'delete' | 'restore' | 'move' | 'system';
  changes?: { field: string; from: unknown; to: unknown }[];
  reason?: string;
}
export interface TrashItem {
  id: string;
  col: string;
  rec: Rec & Record<string, unknown>;
  at: string;
  by: string;
}

export const AI_TASKS = [
  'capability_writer',
  'splitter',
  'legal',
  'decision_prep',
  'decision_update',
  'pi_scope',
  'moments',
  'dependencies',
  'field',
  'exposure',
  'mockup',
  'one_pager',
  'concept_from_text',
  'derive',
] as const;
export type AiTask = (typeof AI_TASKS)[number];
export interface Feedback {
  at: string;
  by: string;
  reasons: string[];
  note: string;
  excerpt: string;
  applied: boolean;
}
export interface Skill extends Rec {
  title: string;
  where: string;
  text: string;
  examples: string[];
  feedback: Feedback[];
}
export interface PiObjective {
  title: string;
  context: string;
  caps: string[];
  krs: { t: string; status: 'source' | 'proposal' | 'approved' }[];
  prio: string;
  deps: string;
  deadline: string;
  clarify: string;
  goal: string;
}
export interface PiScope extends Rec {
  pi: Quarter;
  objectives: PiObjective[];
  engine: 'rules' | 'ai';
  history: { at: string; by: string; request: string; changes: string[] }[];
}
export interface Moment {
  title: string;
  outcome: string;
  cardId: string;
  q: Quarter;
  surface: string;
}
/** priority of a PI goal: must have, committed, or agreed not to fit this PI */
export type PiPriority = 'must' | 'committed' | 'out';
export const PI_PRIORITIES: { id: PiPriority; label: string }[] = [
  { id: 'must', label: 'Must have' },
  { id: 'committed', label: 'Committed' },
  { id: 'out', label: 'Doesn’t fit' },
];
/** one goal of a planning interval (PI = a roadmap quarter): what we want to reach, how we measure it, which items deliver it */
export interface PiGoal extends Rec {
  pi: Quarter;
  order: number;
  title: string;
  context: string;
  priority: PiPriority;
  krs: string[];
  caps: string[];
  goal: string;
  deps: string;
  closed?: { outcome: 'success' | 'failed'; note: string; at: string; by: string };
}
/** a planning interval's dates when they differ from the calendar quarter; the record id is the quarter, e.g. 27Q1 */
export interface Pi extends Rec {
  start: string;
  end: string;
  name?: string;
}
export const COLLECTIONS = [
  'cards',
  'lanes',
  'concepts',
  'decisions',
  'strategy',
  'proposals',
  'graph',
  'skills',
  'piscopes',
  'pigoals',
  'pis',
  'extdeps',
  'settings',
] as const;
export type Collection = (typeof COLLECTIONS)[number];
/** settings records: the design system and the one-pager box template */
export type Setting = (DesignSystem | OnePagerTemplate) & Rec;
/** record type of each collection, so the store and the client hand out typed records */
export interface CollectionTypes {
  cards: Card;
  lanes: Lane;
  concepts: Concept;
  decisions: Decision;
  strategy: Strategy;
  proposals: Proposal;
  graph: Graph;
  skills: Skill;
  piscopes: PiScope;
  pigoals: PiGoal;
  pis: Pi;
  extdeps: ExtDep;
  settings: Setting;
}

export interface Me {
  role: Role;
  name: string;
  writeAccess: 'all' | 'admin';
  version: string;
  ai?: boolean;
  jira?: boolean;
  auth?: 'open' | 'accounts';
  signedIn?: boolean;
  email?: string;
  mustChange?: boolean;
}
export interface Patch {
  baseRev: number;
  base: Record<string, unknown>;
  set: Record<string, unknown>;
  reason?: string;
  force?: string[];
}
export interface Conflict {
  field: string;
  base: unknown;
  theirs: unknown;
  mine: unknown;
}
