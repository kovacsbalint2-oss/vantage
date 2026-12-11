import type { Card, Concept } from '@vantage/shared';
import type { Store } from './store.js';
import type { Doc } from './persistence.js';

/** Keeps the links between records consistent on every write, inside the same transaction:
 *  - a card's `concepts` is the canonical membership; a concept element may only name cards of that concept
 *    (naming a card in an element adds the concept to the card; leaving a concept drops the card from its elements);
 *  - a deleted card disappears from prerequisites, concept elements and PI goals. */
export function reconcileLinks(s: Store, col: string, rec: Doc | undefined, prev: Doc | undefined, by: string) {
  const who = `${by} · links`;
  if (col === 'cards' && rec && prev) leftConcepts(s, rec as unknown as Card, prev as unknown as Card, who);
  if (col === 'cards' && !rec && prev) cardDeleted(s, prev.id, who);
  if (col === 'concepts' && rec) elementsNameMembers(s, rec as unknown as Concept, who);
}

const patch = (
  s: Store,
  col: 'cards' | 'concepts' | 'pigoals',
  id: string,
  set: Record<string, unknown>,
  by: string,
  reason: string,
) => {
  const cur = s.get(col, id) as unknown as Doc;
  s.update(col, id, { baseRev: cur.rev, base: {}, set, force: Object.keys(set), reason }, by);
};

function leftConcepts(s: Store, c: Card, prev: Card, by: string) {
  const gone = (prev.concepts || []).filter(k => !(c.concepts || []).includes(k));
  for (const k of gone) {
    const con = s.get('concepts', k);
    if (!con?.elements?.some(e => e.caps.some(x => x.cardId === c.id))) continue;
    const elements = con.elements.map(e => ({ ...e, caps: e.caps.filter(x => x.cardId !== c.id) }));
    patch(s, 'concepts', k, { elements }, by, `“${c.title}” left the concept`);
  }
}

function elementsNameMembers(s: Store, con: Concept, by: string) {
  const named = new Set((con.elements || []).flatMap(e => e.caps.map(x => x.cardId)));
  for (const id of named) {
    const card = s.get('cards', id);
    if (card && !(card.concepts || []).includes(con.id))
      patch(s, 'cards', id, { concepts: [...(card.concepts || []), con.id] }, by, `Named in “${con.title}”`);
  }
}

function cardDeleted(s: Store, id: string, by: string) {
  for (const c of s.list('cards'))
    if ((c.prereqs || []).includes(id))
      patch(s, 'cards', c.id, { prereqs: c.prereqs.filter(p => p !== id) }, by, 'Prerequisite deleted');
  for (const con of s.list('concepts'))
    if (con.elements?.some(e => e.caps.some(x => x.cardId === id)))
      patch(
        s,
        'concepts',
        con.id,
        { elements: con.elements.map(e => ({ ...e, caps: e.caps.filter(x => x.cardId !== id) })) },
        by,
        'Item deleted',
      );
  for (const g of s.list('pigoals'))
    if (g.caps.includes(id)) patch(s, 'pigoals', g.id, { caps: g.caps.filter(x => x !== id) }, by, 'Item deleted');
}
