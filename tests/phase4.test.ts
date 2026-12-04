import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
import {
  agentSpec,
  cleanScreens,
  extConflict,
  extDueMonth,
  mockupRules,
  onePagerRules,
  type Card,
  type Concept,
  type ExtDep,
} from '@vantage/shared';
let dir = '',
  ctx: Awaited<ReturnType<typeof build>>;
const H = { 'x-vantage-name': 'Tester' };
const inj = (o: Parameters<typeof ctx.app.inject>[0]) => ctx.app.inject(o);
const admin = async () => {
  const l = await inj({ method: 'POST', url: '/api/login', payload: { password: 'pw' } });
  const ck = l.cookies[0];
  return { ...H, cookie: `${ck.name}=${ck.value}` };
};
beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'vantage-'));
  ctx = await build({
    dataDir: dir,
    writeAccess: 'all',
    adminHash: hashPassword('pw'),
    secret: 's',
    seed: 'sample',
    secureCookie: false,
    ai: { provider: 'mock', key: '', model: '', baseUrl: '' },
  });
});
afterEach(async () => {
  await ctx.app.close();
  rmSync(dir, { recursive: true, force: true });
});
const card = (id: string, q: string, status = 'backlog', concepts: string[] = []) =>
  ({ id, q, status, kind: 'capability', concepts }) as unknown as Card;
const ext = (p: Partial<ExtDep>) => ({ cards: [], concepts: [], due: '', ...p }) as ExtDep;
describe('external dependency rules', () => {
  it('reads expected delivery as a month', () => {
    expect(extDueMonth('27Q2')).toBe('2027-06');
    expect(extDueMonth('2027 Q1')).toBe('2027-03');
    expect(extDueMonth('2027-09-15')).toBe('2027-09');
    expect(extDueMonth('2028')).toBe('2028-12');
    expect(extDueMonth('soon')).toBe('');
    expect(extDueMonth('2027-13')).toBe('');
  });
  it('flags a conflict only when it arrives after the earliest unfinished item starts', () => {
    const cs = [card('a', '27Q1', 'done', ['k']), card('b', '27Q2', 'dev', ['k']), card('c', '27Q4')];
    expect(extConflict(ext({ concepts: ['k'], due: '27Q2' }), cs)).toMatchObject({ due: '2027-06', start: '2027-04' });
    expect(extConflict(ext({ concepts: ['k'], due: '2027-03' }), cs)).toBeNull();
    expect(extConflict(ext({ cards: ['c'], due: '27Q3' }), cs)).toBeNull();
    expect(extConflict(ext({ cards: ['c'], due: '' }), cs)).toBeNull();
  });
});
describe('drafts without AI', () => {
  it('one-pager uses only the concept and marks gaps', () => {
    const k = {
      id: 'k',
      title: 'T',
      status: 'Drafted',
      summary: { pill: '', problem: '', goal: 'G', why: '', value: '' },
      kpis: [{ name: 'NPS', what: '', base: '', target: '+10' }],
      elements: [],
      flow: [],
      deliverables: [],
      external: [],
      questions: [],
    } as unknown as Concept;
    const p = onePagerRules(k, [], ['1', '2', '3', '4', '5', '6']);
    expect(p.boxes).toHaveLength(6);
    expect(p.boxes[0].items).toEqual(['G']);
    expect(p.boxes[1].items).toEqual(['[to clarify]']);
    expect(p.stats[0]).toMatchObject({ k: 'NPS', v: '+10' });
    expect(p.ai).toBe(false);
  });
  it('mockup blocks are sanitised', () => {
    expect(mockupRules('Pay', '')).toHaveLength(3);
    const s = cleanScreens([
      {
        title: 'x',
        blocks: [
          { t: 'script', text: 'a' },
          { t: 'button', text: 'Go', items: 'no' },
        ],
      },
      { title: 'empty', blocks: [] },
      'junk',
    ]);
    expect(s).toHaveLength(1);
    expect(s[0].blocks.map(b => b.t)).toEqual(['text', 'button']);
    expect(s[0].blocks[1].items).toBeUndefined();
    expect(cleanScreens(null)).toEqual([]);
  });
});
describe('agent spec', () => {
  it('carries goal, acceptance checklist, prerequisites and guardrails', () => {
    const c = {
      id: 'a',
      title: 'Pay',
      q: '27Q1',
      status: 'ready',
      kind: 'capability',
      goal: 'G1',
      prereqs: ['b'],
      concepts: [],
      spec: {
        goal: 'Pay fast',
        why: '',
        who: '',
        scope: ['Cards'],
        ac: ['## Main', 'Pays in 3 taps'],
        success: [],
        out: [],
        notes: '',
      },
      legal: { state: '' },
    } as unknown as Card;
    const b = { ...c, id: 'b', title: 'Wallet', prereqs: [], goal: '' } as Card;
    const md = agentSpec(
      c,
      [c, b],
      {
        goals: [{ id: 'G1', title: 'Easy', outcome: 'O', measure: 'M' }],
        principles: ['Privacy first'],
        nonGoals: ['Crypto'],
      } as never,
      [],
    );
    expect(md).toContain('# Pay');
    expect(md).toContain('G1 “Easy”');
    expect(md).toContain('### Main');
    expect(md).toContain('- [ ] Pays in 3 taps');
    expect(md).toContain('Wallet (2027 Q1, ready)');
    expect(md).toContain('- Crypto');
    expect(
      agentSpec({ ...c, goal: '', exception: { reason: 'Legal duty', by: 'x', at: '' } } as Card, [c], undefined, []),
    ).toContain('Off strategy by decision: Legal duty');
  });
});
describe('phase 4 on the server', () => {
  it('seeds external dependencies and stores the AI exposure only as a proposal', async () => {
    const h = await admin();
    expect(ctx.store.get('extdeps', 'x1')).toBeTruthy();
    const r = (await inj({ method: 'POST', url: '/api/ai/exposure', headers: h, payload: { extId: 'x1' } })).json();
    expect(r.level).toBe('high');
    const x = ctx.store.get('extdeps', 'x1') as unknown as ExtDep;
    expect(x.exposure).toBe('');
    expect(x.aiExposure).toMatchObject({ level: 'high' });
  });
  it('mockup, one-pager, concept from text and derive answer for admins only', async () => {
    const h = await admin();
    const el = (ctx.store.get('concepts', 'plugcharge') as unknown as Concept).elements[0];
    expect(
      (
        await inj({
          method: 'POST',
          url: '/api/ai/mockup',
          headers: H,
          payload: { conceptId: 'plugcharge', elementId: el.id },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await inj({
          method: 'POST',
          url: '/api/ai/mockup',
          headers: h,
          payload: { conceptId: 'plugcharge', elementId: el.id, platform: 'web' },
        })
      ).json().screens.length,
    ).toBeGreaterThan(0);
    expect(
      (await inj({ method: 'POST', url: '/api/ai/one_pager', headers: h, payload: { conceptId: 'plugcharge' } })).json()
        .boxes,
    ).toHaveLength(6);
    expect(
      (
        await inj({
          method: 'POST',
          url: '/api/ai/concept_from_text',
          headers: h,
          payload: { text: 'Home charging\nCharge at home for less' },
        })
      ).json().title,
    ).toBe('Home charging');
    expect(
      (await inj({ method: 'POST', url: '/api/ai/concept_from_text', headers: h, payload: { text: ' ' } })).statusCode,
    ).toBe(400);
    expect(
      (await inj({ method: 'POST', url: '/api/ai/derive', headers: h, payload: { goalId: 'G2' } })).json().capabilities
        .length,
    ).toBeGreaterThan(0);
    expect(
      (await inj({ method: 'POST', url: '/api/ai/derive', headers: h, payload: { goalId: 'nope' } })).statusCode,
    ).toBe(404);
  });
  it('settings hold the design system', async () => {
    const r = await inj({
      method: 'POST',
      url: '/api/settings',
      headers: H,
      payload: { id: 'design', data: { name: 'Acme', text: 'Use cards', colors: { primary: '#ff0000' } } },
    });
    expect(r.statusCode).toBe(200);
    expect(ctx.store.get('settings', 'design')).toMatchObject({ name: 'Acme' });
  });
});
describe('scripted mock replies', () => {
  it('replays the script per task and falls back to the mock', async () => {
    await ctx.app.close();
    rmSync(dir, { recursive: true, force: true });
    dir = mkdtempSync(path.join(tmpdir(), 'vantage-'));
    ctx = await build({
      dataDir: dir,
      writeAccess: 'all',
      adminHash: hashPassword('pw'),
      secret: 's',
      seed: 'sample',
      secureCookie: false,
      ai: {
        provider: 'mock',
        key: '',
        model: '',
        baseUrl: '',
        script: {
          legal: [
            { suggested: 'yellow', why: 'one', gaps: [], questions: [] },
            { suggested: 'red', why: 'two', gaps: [], questions: [] },
          ],
        },
      },
    });
    const h = await admin();
    const call = async () =>
      (await inj({ method: 'POST', url: '/api/ai/legal', headers: h, payload: { cardId: 'c06' } })).json();
    expect((await call()).why).toBe('one');
    expect((await call()).why).toBe('two');
    expect((await call()).why).toBe('one');
    expect(
      (await inj({ method: 'POST', url: '/api/ai/one_pager', headers: h, payload: { conceptId: 'plugcharge' } })).json()
        .boxes,
    ).toHaveLength(6);
  });
});
