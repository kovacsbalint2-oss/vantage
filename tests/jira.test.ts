import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer, type Server } from 'node:http';
import { build } from '../server/src/app.js';
import { hashPassword } from '../server/src/auth.js';
import { syncField, type Card } from '@vantage/shared';
describe('three-way title sync', () => {
  it('decides per side', () => {
    expect(syncField('A', 'A', 'A').action).toBe('none');
    expect(syncField('A', 'B', 'A')).toEqual({ action: 'push', value: 'B' });
    expect(syncField('A', 'A', 'C')).toEqual({ action: 'take', value: 'C' });
    expect(syncField('A', 'B', 'C').action).toBe('conflict');
    expect(syncField(undefined, 'B', 'C').action).toBe('conflict');
    expect(syncField('A', 'B', 'B').action).toBe('none');
  });
});
let dir = '',
  ctx: Awaited<ReturnType<typeof build>>,
  fake: Server;
const issues: Record<string, { summary: string; cat: string }> = {};
const links: [string, string][] = [];
let n = 0;
const H = { 'x-vantage-name': 'Tester' };
const inj = (o: Parameters<typeof ctx.app.inject>[0]) => ctx.app.inject(o);
beforeEach(async () => {
  for (const k of Object.keys(issues)) delete issues[k];
  links.length = 0;
  n = 0;
  fake = createServer((req, res) => {
    let b = '';
    req.on('data', d => {
      b += d;
    });
    req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      const body = b ? JSON.parse(b) : {};
      if (req.method === 'POST' && req.url === '/rest/api/3/issue') {
        const k = `VT-${++n}`;
        issues[k] = { summary: body.fields.summary, cat: 'new' };
        res.end(JSON.stringify({ key: k }));
        return;
      }
      if (req.method === 'POST' && req.url === '/rest/api/3/issueLink') {
        links.push([body.outwardIssue.key, body.inwardIssue.key]);
        res.statusCode = 201;
        res.end('');
        return;
      }
      const m = /issue\/(VT-\d+)/.exec(req.url || '');
      if (m && req.method === 'PUT') {
        if (body.fields.summary) issues[m[1]].summary = body.fields.summary;
        res.statusCode = 204;
        res.end();
        return;
      }
      if (m) {
        const i = issues[m[1]];
        res.end(
          JSON.stringify({ fields: { summary: i.summary, status: { name: i.cat, statusCategory: { key: i.cat } } } }),
        );
        return;
      }
      res.statusCode = 404;
      res.end('{}');
    });
  });
  await new Promise<void>(ok => fake.listen(0, ok));
  const port = (fake.address() as { port: number }).port;
  dir = mkdtempSync(path.join(tmpdir(), 'vantage-'));
  ctx = await build({
    dataDir: dir,
    writeAccess: 'all',
    adminHash: hashPassword('pw'),
    secret: 's',
    seed: 'sample',
    secureCookie: false,
    jira: { base: `http://localhost:${port}`, email: 'a@b.c', token: 't', project: 'VT', issueType: 'Story' },
  });
});
afterEach(async () => {
  await ctx.app.close();
  rmSync(dir, { recursive: true, force: true });
  fake.close();
});
const admin = async () => {
  const l = await inj({ method: 'POST', url: '/api/login', payload: { password: 'pw' } });
  const ck = l.cookies[0];
  return { ...H, cookie: `${ck.name}=${ck.value}` };
};
const card = (id: string) => ctx.store.get('cards', id) as unknown as Card;
describe('Jira two-way sync', () => {
  it('exports, links prerequisites as Blocks, merges titles and keeps conflicts for a person', async () => {
    const h = await admin();
    const q = card('c04').q;
    const q2 = card('c03').q;
    await inj({ method: 'POST', url: '/api/jira/export', headers: h, payload: { q: q2 } });
    const ex = (await inj({ method: 'POST', url: '/api/jira/export', headers: h, payload: { q } })).json();
    expect(ex.created).toBeGreaterThan(0);
    const k3 = card('c03').jira!.key,
      k4 = card('c04').jira!.key;
    expect(links).toContainEqual([k3, k4]); // c03 blocks c04
    const again = (await inj({ method: 'POST', url: '/api/jira/sync', headers: h, payload: {} })).json();
    expect(again.links).toBe(0);
    // Jira side changes the title and status → taken
    issues[k4].summary = 'CA integration (renamed in Jira)';
    issues[k4].cat = 'indeterminate';
    let r = (await inj({ method: 'POST', url: '/api/jira/sync', headers: h, payload: {} })).json();
    expect(r.changed).toBeGreaterThan(0);
    expect(card('c04').title).toBe('CA integration (renamed in Jira)');
    expect(card('c04').status).toBe('dev');
    // Vantage side changes → pushed
    const c = card('c04');
    await inj({
      method: 'PATCH',
      url: '/api/cards/c04',
      headers: H,
      payload: { baseRev: c.rev, base: { title: c.title }, set: { title: 'CA integration v2' } },
    });
    await inj({ method: 'POST', url: '/api/jira/sync', headers: h, payload: {} });
    expect(issues[k4].summary).toBe('CA integration v2');
    // both change → conflict, nothing overwritten
    const c2 = card('c04');
    await inj({
      method: 'PATCH',
      url: '/api/cards/c04',
      headers: H,
      payload: { baseRev: c2.rev, base: { title: c2.title }, set: { title: 'Vantage title' } },
    });
    issues[k4].summary = 'Jira title';
    r = (await inj({ method: 'POST', url: '/api/jira/sync', headers: h, payload: {} })).json();
    expect(r.conflicts).toBe(1);
    expect(r.open).toBe(1);
    expect(card('c04').title).toBe('Vantage title');
    expect(issues[k4].summary).toBe('Jira title');
    expect(card('c04').jira!.conflict).toMatchObject({ vantage: 'Vantage title', jira: 'Jira title' });
    // a person keeps the Jira title
    expect(
      (await inj({ method: 'POST', url: '/api/jira/resolve', headers: H, payload: { cardId: 'c04', keep: 'jira' } }))
        .statusCode,
    ).toBe(403);
    await inj({ method: 'POST', url: '/api/jira/resolve', headers: h, payload: { cardId: 'c04', keep: 'jira' } });
    expect(card('c04').title).toBe('Jira title');
    expect(card('c04').jira!.conflict).toBeUndefined();
    r = (await inj({ method: 'POST', url: '/api/jira/sync', headers: h, payload: {} })).json();
    expect(r.open).toBe(0);
  });
});
