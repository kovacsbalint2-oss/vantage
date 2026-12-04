/* Phase 2 browser checks: node tests/e2e/phase2.mjs http://localhost:8080 [screenshotDir] (needs an admin password "test" on a fresh sample workspace) */
import { closeBrowser } from './cov.mjs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] || 'http://localhost:8080',
  shots = process.argv[3];
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
const p = await ctx.newPage();
await ctx.addInitScript(() => {
  try {
    localStorage.setItem('vantage-name', 'Tester');
  } catch {}
});
const errs = [];
p.on('pageerror', e => errs.push(e.message));
p.on('console', m => {
  if (m.type() === 'error') errs.push(m.text());
});
const ok = (n, c) => {
  console.log((c ? 'ok   ' : 'FAIL ') + n);
  if (!c) process.exitCode = 1;
};
const shot = async n => {
  if (shots) await p.screenshot({ path: `${shots}/${n}.png` });
};
await p.goto(base + '/#/strategy');
await p.waitForSelector('.smrow');
ok('strategy map has goal rows', (await p.$$('.smrow')).length >= 4);
await shot('strategy');
await p.click('text=Edit strategy');
await p.fill('.view textarea >> nth=0', 'Charging is as easy as parking.');
await p.click('.acts .btn.pri');
await p.waitForSelector('.vision');
ok('strategy vision saved', (await p.textContent('.vision')).includes('easy as parking'));
for (const [t, n] of [
  ['Strategic', 'rm-strategic'],
  ['Discovery', 'rm-discovery'],
  ['Service timeline', 'rm-timeline'],
]) {
  await p.goto(base + '/#/roadmap');
  await p.click(`.tabs button:has-text("${t}")`);
  await p.waitForTimeout(300);
  await shot(n);
}
ok('timeline rows', (await p.$$('.tlr')).length === 3);
await p.goto(base + '/#/concepts');
await p.waitForSelector('.ccard');
await shot('concepts');
await p.click('.ccard a:has-text("Plug & Charge")');
await p.waitForSelector('.chead');
for (const t of [
  'Executive summary',
  'Proposed solution',
  'Schedule',
  'Follow-on solutions',
  'Dependencies and legal',
  'One-pager',
]) {
  await p.click(`.tabs button:has-text("${t}")`);
  await p.waitForTimeout(200);
  await shot('c-' + t.split(' ')[0].toLowerCase());
}
await p.click('.tabs button:has-text("Executive summary")');
await p.click('.tabp .edit');
await p.fill('.cedit input >> nth=1', 'Plug in, walk away.');
await p.click('.cedit .btn.pri');
await p.waitForSelector('.pill:has-text("walk away")', { timeout: 5000 }).catch(() => {});
ok('concept summary saved', (await p.textContent('.pill')).includes('walk away'));
await p.click('.tabs button:has-text("Schedule")');
await p.click('.deliv >> nth=0 >> text=Shift…');
await p.selectOption('.modal select', '1');
await p.fill('.modal textarea', 'Authority later');
await shot('shift');
await p.click('.modal .btn.pri');
await p.waitForTimeout(500);
ok(
  'deliverable shifted, log has reason',
  (await (await fetch(base + '/api/log')).json()).some(e => (e.reason || '').includes('Authority later')),
);
await p.click('text=Earlier versions');
await p.waitForSelector('.modal li');
ok('versions listed', (await p.$$('.modal .trash li')).length >= 1);
await p.keyboard.press('Escape');
await p.goto(base + '/#/decisions');
await p.waitForSelector('.heat');
await shot('decisions');
await p.click('.dc >> nth=0');
await p.waitForSelector('.drawer.wide');
await p.fill('.drawer.wide input >> nth=1', 'Board');
await p.click('.drawer.wide .acts .btn.pri');
await p.waitForTimeout(400);
ok(
  'decision maker saved',
  (await (await fetch(base + '/api/data')).json()).cols.decisions.d01.maker === 'Board' ||
    (await p.textContent('.dlist')).includes('Board'),
);
await p.click('text=Delay scenario…');
await p.click('.modal .btn.pri');
await p.waitForTimeout(400);
await shot('decision');
await p.click('.tabs button:has-text("Questions to decide")');
await p.waitForTimeout(300);
await shot('questions');
await p.goto(base + '/#/dependencies');
await p.waitForSelector('.gn');
await shot('map');
const n = await p.$('.gn');
const bb = await n.boundingBox();
await p.mouse.move(bb.x + 20, bb.y + 20);
await p.mouse.down();
await p.mouse.move(bb.x + 120, bb.y + 140, { steps: 5 });
await p.mouse.up();
await p.waitForTimeout(500);
ok('map node moved and saved', (await (await fetch(base + '/api/data')).json()).cols.graph.main.nodes[0].x !== 80);
await p.goto(base + '/#/proposals');
await p.waitForSelector('.prop');
ok('proposal waits', (await p.textContent('.prop')).includes('pending'));
await p.click('text=Admin login');
await p.fill('.modal input[name=p]', 'test');
await p.click('.modal .btn.pri');
await p.waitForTimeout(500);
await p.click('.prop >> text=Apply selected');
await p.waitForTimeout(600);
ok('proposal applied', (await p.textContent('.prop')).includes('applied'));
await shot('proposals');
const m = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true })).newPage();
for (const r of ['concepts/plugcharge', 'decisions', 'strategy']) {
  await m.goto(base + '/#/' + r);
  await m.waitForTimeout(700);
  ok(
    `no page overflow on a phone: ${r}`,
    await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
  );
}
ok('no console errors', !errs.length);
if (errs.length) console.log(errs.slice(0, 5));
await closeBrowser(b);
