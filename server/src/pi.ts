import {
  decisionItems,
  decisionOpen,
  deliverablePeriod,
  qIdx,
  type Card,
  type Concept,
  type Decision,
  type PiObjective,
} from '@vantage/shared';
import type { Store } from './store.js';
/** rule-based PI Input Scope draft (no AI): one objective per concept with work in the PI; KRs from the exit criteria of the
 *  deliverables that fall in the PI; dependencies from open decisions and prerequisites outside the PI; notes on what is missing */
export function piDraft(store: Store, pi: string): PiObjective[] {
  const cards = store.list('cards').map(c => c as unknown as Card);
  const map = new Map(cards.map(c => [c.id, c]));
  const inPi = cards.filter(c => c.q === pi && c.kind !== 'moment');
  const decs = store
    .list('decisions')
    .map(d => d as unknown as Decision)
    .filter(decisionOpen);
  const groups = new Map<string, Card[]>();
  inPi.forEach(c => {
    const k = c.concepts[0] || '';
    groups.set(k, [...(groups.get(k) || []), c]);
  });
  return [...groups.entries()].map(([k, cs]) => {
    const con = k ? (store.get('concepts', k) as unknown as Concept) : undefined;
    const delivs = (con?.deliverables || []).filter(d => {
      const p = deliverablePeriod(cards, d.id, d.plannedQ);
      return p.from && qIdx(p.from) <= qIdx(pi) && qIdx(p.to!) >= qIdx(pi);
    });
    const ds = decs.filter(d => decisionItems(d, map).some(c => cs.includes(c)));
    const pre = [...new Set(cs.flatMap(c => c.prereqs))]
      .map(id => map.get(id))
      .filter((p): p is Card => !!p && p.q !== pi && p.status !== 'done');
    const goals = cs.map(c => c.goal).filter(Boolean);
    const goal = goals.sort((a, b) => goals.filter(x => x === b).length - goals.filter(x => x === a).length)[0] || '';
    const clarify = [
      cs.some(c => !c.spec.ac.length)
        ? `${cs.filter(c => !c.spec.ac.length).length} item(s) lack acceptance criteria`
        : '',
      cs.some(c => ['red', 'yellow'].includes(c.legal.state)) ? 'legal readiness is red or yellow' : '',
      con ? '' : 'items without a concept: the team phrases the business outcome',
    ]
      .filter(Boolean)
      .join('; ');
    return {
      title: con?.title || 'Items without a concept',
      context: con ? `${con.summary.value || con.summary.goal}` : '',
      caps: cs.map(c => c.id),
      krs: delivs.filter(d => d.exit).map(d => ({ t: `${d.name}: ${d.exit}`, status: 'source' as const })),
      prio: '',
      deps: [...ds.map(d => `Decision: ${d.title}`), ...pre.map(p => `Needs: ${p.title} (${p.q})`)].join('\n'),
      deadline: '',
      clarify,
      goal,
    };
  });
}
