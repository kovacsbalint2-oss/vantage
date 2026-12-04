import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
let dir = '',
  ctx: Awaited<ReturnType<typeof build>>,
  fake: Server | null = null;
const issues: Record<string, { summary: string; status: string }> = {};
const H = { 'x-vantage-name': 'Tester' };
async function start(jiraPort?: number) {
  dir = mkdtempSync(path.join(tmpdir(), 'vantage-'));
  ctx = await build({
    dataDir: dir,
    writeAccess: 'all',
    adminHash: hashPassword('pw'),
    secret: 's',
    seed: 'sample',
    secureCookie: false,
    ai: { provider: 'mock', key: '', model: '', baseUrl: '' },
    jira: jiraPort
      ? { base: `http://127.0.0.1:${jiraPort}`, email: 'a@b.c', token: 't', project: 'VT', issueType: 'Epic' }
      : undefined,
  });
}
const inj = (o: Parameters<typeof ctx.app.inject>[0]) => ctx.app.inject(o);
const admin = async () => {
  const l = await inj({ method: 'POST', url: '/api/login', payload: { password: 'pw' } });
  const ck = l.cookies[0];
  return { ...H, cookie: `${ck.name}=${ck.value}` };
};
afterEach(async () => {
  await ctx.app.close();
  rmSync(dir, { recursive: true, force: true });
  fake?.close();
  fake = null;
});
describe('AI on the server', () => {
  beforeEach(() => start());
  it('is admin only and returns a proposal for the capability writer', async () => {
    expect(
      (await inj({ method: 'POST', url: '/api/ai/capability_writer', headers: H, payload: { cardId: 'c04' } }))
        .statusCode,
    ).toBe(403);
    const r = (
      await inj({
        method: 'POST',
        url: '/api/ai/capability_writer',
        headers: await admin(),
        payload: { cardId: 'c04' },
      })
    ).json();
    expect(r.fields.ac.length).toBeGreaterThan(0);
    expect(r.strategy_check.goal).toBe('G1');
    expect(ctx.store.get('cards', 'c04')!.spec).toMatchObject({ ac: [] });
  });
  it('turns a decision into a pending proposal; applying marks the field as AI content; undo restores it', async () => {
    const h = await admin();
    const r = (
      await inj({
        method: 'POST',
        url: '/api/ai/decision_update',
        headers: h,
        payload: { decisionId: 'd01', text: 'We contract CA Alpha.' },
      })
    ).json();
    expect(r.proposal.status).toBe('pending');
    const it0 = r.proposal.items[0];
    expect(it0).toMatchObject({ op: 'field', field: 'spec.out' });
    await inj({ method: 'POST', url: `/api/proposals/${r.proposal.id}/apply`, headers: h, payload: { sel: [0] } });
    const c = ctx.store.get('cards', it0.cardId)!;
    expect((c.spec as { out: string[] }).out).toEqual(it0.to);
    expect(c.ai).toContain('spec.out');
    await inj({ method: 'POST', url: `/api/proposals/${r.proposal.id}/undo`, headers: h });
    expect((ctx.store.get('cards', it0.cardId)!.spec as { out: string[] }).out).toEqual(it0.from);
  });
  it('collects feedback on a skill and proposes an improved skill', async () => {
    await inj({
      method: 'POST',
      url: '/api/skills/capability_writer/feedback',
      headers: H,
      payload: { reasons: ['Too generic'], note: 'Name the user role.' },
    });
    expect((ctx.store.get('skills', 'capability_writer')!.feedback as unknown[]).length).toBe(1);
    const r = (await inj({ method: 'POST', url: '/api/ai-improve/capability_writer', headers: await admin() })).json();
    expect(r.text).toContain('Name the user role.');
  });
  it('drafts the PI Input Scope without AI', async () => {
    const q = ctx.store.get('cards', 'c07')!.q as string;
    const r = (await inj({ url: `/api/pi/${q}/draft` })).json();
    const fleet = r.objectives.find((o: { title: string }) => o.title === 'Fleet portal');
    expect(fleet.caps).toContain('c07');
    expect(fleet.deps).toMatch(/Decision/);
  });
});
describe('exports', () => {
  beforeEach(() => start());
  it('builds the executive overview without JavaScript', async () => {
    const r = await inj({ url: '/api/export/executive' });
    expect(r.statusCode).toBe(200);
    expect(r.body).not.toMatch(/<script/i);
    for (const t of ['Executive summary', 'Timeline', 'Roadmap', 'Decisions', 'Concepts', 'Plug &amp; Charge'])
      expect(r.body).toContain(t);
    expect(r.body).not.toContain('Smart off-peak charging</h2>'); // Drafted concepts are not exported
  });
  it('refuses the export when the integrity check fails, and explains why in CSV', async () => {
    const c = ctx.store.get('cards', 'c01')!;
    ctx.store.update('cards', 'c01', { baseRev: c.rev, base: {}, set: { prereqs: ['gone'] } }, 't');
    expect((await inj({ url: '/api/export/executive' })).statusCode).toBe(409);
    expect((await inj({ url: '/api/export/integrity.csv' })).body).toMatch(/"FAIL","roadmap"/);
  });
});
describe('Jira', () => {
  it('exports a quarter and imports status changes', async () => {
    fake = createServer((req, res) => {
      let b = '';
      req.on('data', d => {
        b += d;
      });
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        if (req.method === 'POST' && req.url === '/rest/api/3/issue') {
          const k = `VT-${Object.keys(issues).length + 1}`;
          issues[k] = { summary: JSON.parse(b).fields.summary, status: 'new' };
          res.end(JSON.stringify({ key: k }));
          return;
        }
        const m = /issue\/(VT-\d+)/.exec(req.url || '');
        if (m && req.method === 'PUT') {
          res.statusCode = 204;
          res.end();
          return;
        }
        if (m) {
          const i = issues[m[1]];
          res.end(
            JSON.stringify({
              fields: { summary: i.summary + ' (renamed)', status: { name: 'Done', statusCategory: { key: 'done' } } },
            }),
          );
          return;
        }
        res.statusCode = 404;
        res.end('{}');
      });
    });
    await new Promise<void>(ok => fake!.listen(0, ok));
    await start((fake!.address() as { port: number }).port);
    const h = await admin();
    const q = ctx.store.get('cards', 'c01')!.q as string;
    const ex = (await inj({ method: 'POST', url: '/api/jira/export', headers: h, payload: { q } })).json();
    expect(ex.created).toBeGreaterThan(0);
    expect((ctx.store.get('cards', 'c02')!.jira as { key: string }).key).toMatch(/^VT-/);
    const im = (await inj({ method: 'POST', url: '/api/jira/import', headers: h })).json();
    expect(im.changed).toBeGreaterThan(0);
    expect(ctx.store.get('cards', 'c02')!.status).toBe('done');
  });
});
