import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
import {
  doubleClaimed,
  goalProgress,
  piGoalsOf,
  piStats,
  qAdd,
  qNow,
  unassignedItems,
  type Card,
  type PiGoal,
} from '@vantage/shared';

const rec = { rev: 1, createdAt: '2026-01-01', createdBy: 't', updatedAt: '', updatedBy: 't' };
const card = (id: string, q: string, status: Card['status'] = 'backlog', kind: Card['kind'] = 'capability') =>
  ({ ...rec, id, q, status, kind, title: id }) as unknown as Card;
const goal = (id: string, pi: string, caps: string[], extra: Partial<PiGoal> = {}): PiGoal => ({
  ...rec,
  id,
  pi,
  order: 1,
  title: id,
  context: '',
  priority: 'committed',
  krs: ['kr'],
  caps,
  goal: '',
  deps: '',
  ...extra,
});

describe('PI goal rules', () => {
  const cards = new Map(
    [
      card('a', '27Q1', 'done'),
      card('b', '27Q1', 'dev'),
      card('c', '27Q1'),
      card('m', '27Q1', 'backlog', 'moment'),
      card('x', '27Q2'),
    ].map(c => [c.id, c]),
  );
  const gs = [
    goal('g1', '27Q1', ['a', 'b']),
    goal('g2', '27Q1', ['b'], { priority: 'must', closed: { outcome: 'failed', note: 'n', at: '', by: '' } }),
  ];
  it('orders the goals of one PI only', () => {
    const list = piGoalsOf([goal('z', '27Q2', []), { ...gs[1], order: 0 }, gs[0]], '27Q1');
    expect(list.map(g => g.id)).toEqual(['g2', 'g1']);
  });
  it('counts progress from the items that still exist', () => {
    expect(goalProgress(goal('g', '27Q1', ['a', 'b', 'gone']), cards)).toEqual({ done: 1, total: 2 });
  });
  it('finds items of the PI that no goal claims, ignoring moments', () => {
    expect(unassignedItems(gs, cards.values(), '27Q1').map(c => c.id)).toEqual(['c']);
  });
  it('flags an item claimed by two goals', () => {
    expect(doubleClaimed(gs)).toEqual(['b']);
  });
  it('counts every item once in the headline numbers', () => {
    const t = piStats(gs, cards);
    expect(t).toMatchObject({
      goals: 2,
      krs: 2,
      items: 2,
      done: 1,
      closed: 1,
      failed: 1,
      success: 0,
      must: 1,
      committed: 1,
    });
  });
});

describe('PI goals on the server', () => {
  let dir = '',
    ctx: Awaited<ReturnType<typeof build>>;
  const H = { 'x-vantage-name': encodeURIComponent('Tester') };
  beforeEach(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'vantage-'));
    ctx = await build({
      dataDir: dir,
      writeAccess: 'all',
      adminHash: hashPassword('pw'),
      secret: 's',
      seed: 'sample',
      secureCookie: false,
    });
  });
  afterEach(async () => {
    await ctx.app.close();
    rmSync(dir, { recursive: true, force: true });
  });
  it('seeds goals for the previous, current and next PI', () => {
    const pis = new Set(ctx.store.list('pigoals').map(g => g.pi));
    expect([...pis].sort()).toEqual([qAdd(qNow(), -1), qNow(), qAdd(qNow(), 1)].sort());
  });
  it('refuses a goal that claims an item another goal of the PI already serves', async () => {
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/pigoals',
      headers: H,
      payload: { data: { pi: qNow(), title: 'Dup', caps: ['c02'], krs: [], priority: 'committed' } },
    });
    expect(r.statusCode).toBe(409);
    expect(r.json().error).toContain('already serves');
  });
  it('allows the same item in a goal of another PI', async () => {
    const r = await ctx.app.inject({
      method: 'POST',
      url: '/api/pigoals',
      headers: H,
      payload: { data: { pi: qAdd(qNow(), 2), title: 'Later', caps: ['c02'], krs: [], priority: 'committed' } },
    });
    expect(r.statusCode).toBe(200);
  });
});
