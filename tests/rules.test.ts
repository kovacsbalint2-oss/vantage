import { describe, it, expect } from 'vitest';
import {
  decisionCleanup,
  decisionDue,
  decisionLate,
  decisionPriority,
  deliverablePeriod,
  qAdd,
  qNow,
  type Card,
  type Concept,
  type Decision,
} from '@vantage/shared';
const card = (id: string, q: string, extra: Partial<Card> = {}): Card => ({
  id,
  rev: 1,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
  kind: 'capability',
  title: id,
  q,
  lanes: [],
  status: 'backlog',
  concepts: [],
  deliverables: [],
  prereqs: [],
  spec: { goal: '', why: '', who: '', scope: [], ac: [], success: [], out: [], notes: '' },
  legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' },
  ...extra,
});
const dec = (extra: Partial<Decision>): Decision => ({
  id: 'd',
  rev: 1,
  createdAt: '',
  createdBy: '',
  updatedAt: '',
  updatedBy: '',
  title: 'd',
  subject: '',
  rationale: '',
  status: 'Planned',
  maker: '',
  preparer: '',
  proposal: '',
  want: '',
  consequence: 'x',
  mitigation: '',
  impact: '',
  legal: '',
  concepts: [],
  cards: [],
  goals: [],
  ...extra,
});
const now = qNow(),
  Q = (k: number) => qAdd(now, k);
const cards = new Map<string, Card>([
  ['a', card('a', Q(3), { concepts: ['k'], deliverables: ['d1'] })],
  ['b', card('b', Q(5), { deliverables: ['d1'] })],
  ['c', card('c', Q(1), { status: 'done', concepts: ['k'] })],
  ['e', card('e', Q(4))],
]);
describe('deliverable period', () => {
  it('spans the bound capabilities', () => {
    expect(deliverablePeriod(cards.values(), 'd1')).toMatchObject({ from: Q(3), to: Q(5), planned: false });
  });
  it('keeps the planned quarter while nothing is bound', () => {
    expect(deliverablePeriod(cards.values(), 'none', Q(2))).toMatchObject({ from: Q(2), planned: true });
  });
});
describe('decision rules', () => {
  it('deadline = quarter before the earliest unfinished item, through the concept too', () => {
    expect(decisionDue(dec({ concepts: ['k'] }), cards)).toMatchObject({ q: Q(2), fixed: false });
  });
  it('fixed latest date overrides the rule; nothing linked = unscheduled', () => {
    expect(decisionDue(dec({ cards: ['a'], last: Q(6) }), cards)).toMatchObject({ q: Q(6), fixed: true });
    expect(decisionDue(dec({}), cards).q).toBeNull();
  });
  it('late when the deadline passed or comes after the item starts; never when closed', () => {
    expect(decisionLate(dec({ want: Q(-1) }), cards)).toBe(true);
    expect(decisionLate(dec({ cards: ['a'], want: Q(3) }), cards)).toBe(true);
    expect(decisionLate(dec({ cards: ['a'], want: Q(2) }), cards)).toBe(false);
    expect(decisionLate(dec({ want: Q(-1), status: 'Accepted' }), cards)).toBe(false);
  });
  it('priority adds up deadline, affected items, lateness and red legal state', () => {
    expect(decisionPriority(dec({ cards: ['a', 'b', 'e'], want: Q(1), legal: 'red' }), cards)).toMatchObject({
      score: 6,
      level: 'High',
    });
    const p = decisionPriority(dec({ cards: ['b'], want: Q(2), consequence: '' }), cards);
    expect(p).toMatchObject({ score: 3, level: 'Low' });
    expect(p.why.join()).toMatch(/consequence/);
  });
  it('clean-up suggests a status from the data only', () => {
    const cons = new Map<string, Concept>();
    expect(
      decisionCleanup(
        [dec({ id: 'x', cards: ['gone'] }), dec({ id: 'y', decided: { text: 't', option: '', at: '', by: '' } })],
        cards,
        cons,
      ),
    ).toEqual([
      { id: 'x', to: 'Obsolete', why: expect.any(String) },
      { id: 'y', to: 'Accepted', why: expect.any(String) },
    ]);
  });
});
