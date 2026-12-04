import { describe, it, expect } from 'vitest';
import { impactOf, lateDeps, merge, qAdd, qIdx, qLabel, qRange, type Card } from '@vantage/shared';
const card = (id: string, q: string, prereqs: string[] = [], extra: Partial<Card> = {}): Card => ({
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
  prereqs,
  spec: { goal: '', why: '', who: '', scope: [], ac: [], success: [], out: [], notes: '' },
  legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' },
  ...extra,
});
describe('quarters', () => {
  it('adds across years', () => {
    expect(qAdd('26Q4', 1)).toBe('27Q1');
    expect(qAdd('27Q1', -1)).toBe('26Q4');
  });
  it('labels and ranges', () => {
    expect(qLabel('27Q2')).toBe('2027 Q2');
    expect(qRange('26Q3', '27Q1')).toEqual(['26Q3', '26Q4', '27Q1']);
    expect(qIdx('x')).toBeNaN();
  });
});
describe('impact of a move', () => {
  const m = new Map<string, Card>([
    ['a', card('a', '27Q1')],
    ['b', card('b', '27Q2', ['a'])],
    ['c', card('c', '27Q3', ['b'])],
    ['d', card('d', '27Q4', ['a'])],
    ['m', card('m', '27Q2', [], { kind: 'moment', pair: { type: 'card', id: 'b' } })],
  ]);
  it('pushes dependents that would start too early, transitively, and moves paired moments', () => {
    const s = impactOf(m, [{ id: 'a', to: '27Q3' }]);
    expect(s.find(x => x.id === 'b')).toMatchObject({ to: '27Q4', kind: 'dependent', depth: 1 });
    expect(s.find(x => x.id === 'c')).toMatchObject({ to: '28Q1', depth: 2 });
    expect(s.find(x => x.id === 'm')).toMatchObject({ to: '27Q4', kind: 'paired' });
    expect(s.find(x => x.id === 'd')).toBeUndefined();
  });
  it('respects the horizon', () => {
    expect(impactOf(m, [{ id: 'a', to: '27Q3' }], ['27Q1', '27Q4']).find(x => x.id === 'c')?.to).toBe('27Q4');
  });
  it('flags prerequisites planned too late', () => {
    expect(lateDeps(m, card('x', '27Q1', ['b'])).map(c => c.id)).toEqual(['b']);
  });
});
describe('three-way merge', () => {
  const cur = { rev: 3, title: 'T2', q: '27Q1', status: 'dev' };
  it('applies fields the other writer did not touch', () => {
    const r = merge(cur, { baseRev: 2, base: { q: '27Q1' }, set: { q: '27Q2' } });
    expect(r.apply).toEqual({ q: '27Q2' });
    expect(r.conflicts).toEqual([]);
  });
  it('reports a conflict when both changed the same field differently', () => {
    const r = merge(cur, { baseRev: 2, base: { title: 'T1' }, set: { title: 'T3' } });
    expect(r.conflicts[0]).toMatchObject({ field: 'title', theirs: 'T2', mine: 'T3' });
  });
  it('accepts identical changes and forced fields', () => {
    expect(merge(cur, { baseRev: 2, base: { title: 'T1' }, set: { title: 'T2' } }).conflicts).toEqual([]);
    expect(merge(cur, { baseRev: 2, base: { title: 'T1' }, set: { title: 'T3' }, force: ['title'] }).apply).toEqual({
      title: 'T3',
    });
  });
});
