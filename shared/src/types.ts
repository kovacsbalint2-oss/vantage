/** Domain model shared by server and web. Every stored record carries id, rev and audit fields. */
export type Role = 'reader' | 'editor' | 'admin';
export type Quarter = string; // "27Q1"
export type CardStatus = 'backlog' | 'pre' | 'discovery' | 'ready' | 'dev' | 'done' | 'blocked';
export const STATUS: { id: CardStatus; label: string }[] = [
  { id: 'backlog', label: 'Backlog' }, { id: 'pre', label: 'Pre-discovery' }, { id: 'discovery', label: 'Discovery' },
  { id: 'ready', label: 'Ready' }, { id: 'dev', label: 'Development' }, { id: 'done', label: 'Done' }, { id: 'blocked', label: 'Blocked' }];
export type LegalState = '' | 'red' | 'yellow' | 'green';

export interface Rec { id: string; rev: number; createdAt: string; createdBy: string; updatedAt: string; updatedBy: string }

/** kind: capability (roadmap unit), moment (marketable moment: what a customer experiences), improvement (service improvement) */
export interface Card extends Rec {
  kind: 'capability' | 'moment' | 'improvement';
  title: string; q: Quarter; lanes: string[]; status: CardStatus; blockedReason?: string;
  goal?: string; concepts: string[]; deliverables: string[];
  spec: { goal: string; why: string; who: string; scope: string[]; ac: string[]; success: string[]; out: string[]; notes: string };
  legal: { state: LegalState; changes: string; tasks: string; owner: string; due: string; next: string };
  prereqs: string[]; // ids of cards this one depends on
  pair?: { type: 'card' | 'concept'; id: string }; // moments: shifts together with its pair
  outcome?: string; // moments/improvements: "What do we achieve?"
  expedited?: boolean;
  review?: { flagged: boolean; reason?: string; by?: string; at?: string };
  jira?: { key: string; syncedAt?: string };
  ai?: string[]; // fields filled by AI, awaiting review
  order?: number;
}
export interface Goal { id: string; title: string; outcome: string; measure: string; target?: string; by?: string }
export interface Strategy extends Rec { vision: string; goals: Goal[]; principles: string[]; nonGoals: string[] }
export interface Lane extends Rec { name: string; hint: string; order: number; group?: string }
export interface Concept extends Rec { title: string; status: 'Drafted' | 'Prepared' | 'Reviewed' | 'Accepted'; priority: number; summary: { pill: string; problem: string; goal: string; value: string } }
export interface Decision extends Rec { title: string; subject: string; status: 'Planned' | 'In preparation' | 'Accepted' | 'Rejected' | 'Obsolete'; maker: string; want: string; concepts: string[]; cards: string[] }
export interface LogEntry { id: string; at: string; by: string; col: string; recId: string; title: string; action: 'create' | 'update' | 'delete' | 'restore' | 'move' | 'system'; changes?: { field: string; from: unknown; to: unknown }[]; reason?: string }
export interface TrashItem { id: string; col: string; rec: Rec & Record<string, unknown>; at: string; by: string }

export const COLLECTIONS = ['cards', 'lanes', 'concepts', 'decisions', 'strategy'] as const;
export type Collection = typeof COLLECTIONS[number];

export interface Me { role: Role; name: string; writeAccess: 'all' | 'admin'; version: string }
export interface Patch { baseRev: number; base: Record<string, unknown>; set: Record<string, unknown>; reason?: string; force?: string[] }
export interface Conflict { field: string; base: unknown; theirs: unknown; mine: unknown }
