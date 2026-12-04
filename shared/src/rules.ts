import type { Card, Concept, Decision, ExtDep, Quarter } from './types.js';
import { isQ, qAdd, qIdx, qLabel, qNow, qStartMonth } from './quarters.js';
/** Deterministic rules (no AI): deliverable periods, decision deadlines, lateness and priority. */

/** a deliverable's period comes from its bound capabilities; without any, the planned quarter stays (marked planned) */
export function deliverablePeriod(
  cards: Iterable<Card>,
  delivId: string,
  plannedQ?: Quarter,
): { from?: Quarter; to?: Quarter; planned: boolean; cards: Card[] } {
  const cs = [...cards].filter(c => c.deliverables.includes(delivId)).sort((a, b) => qIdx(a.q) - qIdx(b.q));
  if (!cs.length) return { from: plannedQ, to: plannedQ, planned: true, cards: [] };
  return { from: cs[0].q, to: cs[cs.length - 1].q, planned: false, cards: cs };
}
/** items a decision affects: linked directly or through its concepts, unfinished, not moments */
export function decisionItems(d: Decision, cards: Map<string, Card>): Card[] {
  const ids = new Set(d.cards);
  cards.forEach(c => {
    if (c.concepts.some(k => d.concepts.includes(k))) ids.add(c.id);
  });
  return [...ids].map(i => cards.get(i)).filter((c): c is Card => !!c && c.kind !== 'moment' && c.status !== 'done');
}
/** recommended deadline: the end of the quarter before delivery starts; a fixed latest date overrides it */
export function decisionDue(
  d: Decision,
  cards: Map<string, Card>,
): { q: Quarter | null; fixed: boolean; why: string; card?: Card } {
  if (d.last) return { q: d.last, fixed: true, why: 'fixed deadline' };
  const it = decisionItems(d, cards).sort((a, b) => qIdx(a.q) - qIdx(b.q))[0];
  if (!it) return { q: null, fixed: false, why: 'unscheduled: no linked item has a quarter' };
  return { q: qAdd(it.q, -1), fixed: false, why: `delivery starts ${qLabel(it.q)} with “${it.title}”`, card: it };
}
export const decisionOpen = (d: Decision) => !['Accepted', 'Rejected', 'Obsolete'].includes(d.status);
/** late: open, and the deadline (latest, else wanted) has passed, or it is after the earliest linked item starts */
export function decisionLate(d: Decision, cards: Map<string, Card>, now = qNow()): boolean {
  if (!decisionOpen(d)) return false;
  const due = d.last || d.want;
  if (due && qIdx(due) < qIdx(now)) return true;
  const it = decisionItems(d, cards).sort((a, b) => qIdx(a.q) - qIdx(b.q))[0];
  return !!(due && it && qIdx(due) >= qIdx(it.q));
}
/** priority score: deadline (≤1 quarter +3, ≤2 +2, later +1), affected items (≥3 +2, 1–2 +1), late +2, red legal +1 */
export function decisionPriority(
  d: Decision,
  cards: Map<string, Card>,
  now = qNow(),
): { level: 'High' | 'Medium' | 'Low'; score: number; why: string[] } {
  let s = 0;
  const why: string[] = [];
  const due = d.last || d.want;
  if (due) {
    const k = qIdx(due) - qIdx(now);
    if (k <= 1) {
      s += 3;
      why.push(k < 0 ? 'deadline passed' : 'due within a quarter');
    } else if (k <= 2) {
      s += 2;
      why.push('due within two quarters');
    } else {
      s += 1;
      why.push('due later');
    }
  }
  const n = decisionItems(d, cards).length;
  if (n >= 3) {
    s += 2;
    why.push(`${n} items depend on it`);
  } else if (n) {
    s += 1;
    why.push(`${n} item(s) depend on it`);
  }
  if (decisionLate(d, cards, now)) {
    s += 2;
    why.push('late: it holds up delivery');
  }
  if (d.legal === 'red') {
    s += 1;
    why.push('legal readiness is red');
  }
  if (!d.consequence) why.push('consequence of not deciding is not recorded');
  return { level: s >= 6 ? 'High' : s >= 4 ? 'Medium' : 'Low', score: s, why };
}
/** first unfinished item a decision blocks */
export const decisionBlocks = (d: Decision, cards: Map<string, Card>) =>
  decisionItems(d, cards).sort((a, b) => qIdx(a.q) - qIdx(b.q))[0];
/** rule-based clean-up: status changes the data suggests, each with a reason; nothing changes without approval */
export function decisionCleanup(
  decs: Decision[],
  cards: Map<string, Card>,
  concepts: Map<string, Concept>,
): { id: string; to: Decision['status']; why: string }[] {
  const out: { id: string; to: Decision['status']; why: string }[] = [];
  decs.filter(decisionOpen).forEach(d => {
    const gone = d.cards.length && d.cards.every(id => !cards.has(id)) && d.concepts.every(k => !concepts.has(k));
    if (gone) out.push({ id: d.id, to: 'Obsolete', why: 'every linked item and concept was deleted' });
    else if (d.decided?.text)
      out.push({ id: d.id, to: 'Accepted', why: 'a decision text is recorded but the status is still open' });
  });
  return out;
}

/** expected delivery of an external dependency as YYYY-MM: a quarter means its last month; a year means December */
export function extDueMonth(due: string): string {
  const s = String(due || '').trim();
  if (!s) return '';
  let m = /^(\d{2})Q([1-4])$/i.exec(s) || /^20(\d{2})\s*Q([1-4])$/i.exec(s);
  if (m) return `20${m[1]}-${String(+m[2] * 3).padStart(2, '0')}`;
  m = /^(20\d{2})[-./\s]+(\d{1,2})/.exec(s);
  if (m && +m[2] >= 1 && +m[2] <= 12) return `${m[1]}-${String(+m[2]).padStart(2, '0')}`;
  m = /^(20\d{2})$/.exec(s);
  if (m) return `${m[1]}-12`;
  return '';
}
/** roadmap items an external dependency touches: linked directly or through a linked concept (moments excluded) */
export function extItems(x: ExtDep, cards: Map<string, Card> | Card[]): Card[] {
  const all = Array.isArray(cards) ? cards : [...cards.values()];
  const ids = new Set(x.cards);
  return all.filter(c => c.kind !== 'moment' && (ids.has(c.id) || c.concepts.some(k => x.concepts.includes(k))));
}
/** timing conflict (no AI): expected later than the start of the earliest unfinished affected item */
export function extConflict(
  x: ExtDep,
  cards: Map<string, Card> | Card[],
): { due: string; start: string; card: Card } | null {
  const due = extDueMonth(x.due);
  if (!due) return null;
  const open = extItems(x, cards)
    .filter(c => c.status !== 'done' && isQ(c.q))
    .sort((a, b) => qIdx(a.q) - qIdx(b.q));
  const c = open[0];
  if (!c) return null;
  const start = qStartMonth(c.q);
  return due > start ? { due, start, card: c } : null;
}

/** three-way decision for a field kept on both sides (Vantage and Jira) since the last agreed value */
export function syncField(
  base: string | undefined,
  local: string,
  remote: string,
): { action: 'none' | 'push' | 'take' | 'conflict'; value?: string } {
  if (local === remote) return { action: 'none' };
  if (base === undefined) return { action: 'conflict' }; // never synced with a base: a person decides once
  if (remote === base) return { action: 'push', value: local };
  if (local === base) return { action: 'take', value: remote };
  return { action: 'conflict' };
}
