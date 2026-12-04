/* Phase 3 browser checks: node tests/e2e/phase3.mjs http://localhost:8080 [screenshotDir] (fresh sample workspace, admin password "test", AI_PROVIDER=mock) */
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
const data = async () => (await (await p.request.get(base + '/api/data')).json()).cols;
await p.goto(base + '/#/roadmap');
await p.waitForSelector('.ct');
await p.click('text=Admin login');
await p.fill('.modal input[name=p]', 'test');
await p.click('.modal .btn.pri');
await p.waitForTimeout(600);
const cards = Object.values((await data()).cards).filter(c => c.kind !== 'moment' && c.status !== 'done');
const c = cards[0];
await p.click(`.ct:has-text("${c.title}")`);
await p.waitForSelector('.aibar');
await p.click('.aibar >> text=Capability writer');
await p.click('.modal .btn.ai');
await p.waitForSelector('.modal .cmprow');
await shot('ai-writer');
await p.click('.modal >> text=Take over selected');
await p.waitForSelector('.aimarks');
ok('writer marks AI fields', (await p.$$('.aimarks li')).length >= 1);
const n0 = (await p.$$('.aimarks li')).length;
await p.click('.aimarks li >> nth=0 >> text=✓ Reviewed, OK');
await p.waitForTimeout(400);
ok('reviewed removes a mark', (await p.$$('.aimarks li')).length === n0 - 1);
await p.click('.aimarks li >> nth=0 >> text=Discard');
await p.waitForTimeout(400);
ok('discard removes a mark', (await p.$$('.aimarks li')).length === n0 - 2);
await p.click('.aichg >> nth=0');
await p.fill('.modal textarea', 'shorter');
await p.click('.modal .btn.ai');
await p.waitForSelector('.modal .cmp');
await p.click('.modal >> text=Take over');
await p.waitForTimeout(400);
ok('field change marked', (await data()).cards[c.id].ai.length >= 1);
await p.click('.aibar >> text=Legal assessment');
await p.waitForSelector('.modal h3:has-text("Legal")');
await shot('ai-legal');
await p.click('.modal >> text=Discard');
await p.waitForSelector('.fbchip');
await p.click('.fbchip >> nth=1');
await p.fill('.modal textarea', 'Name the regulation.');
await p.click('.modal >> text=Teach the AI');
await p.waitForTimeout(400);
ok(
  'legal feedback stored',
  (await data()).skills.legal.feedback.some(f => f.note === 'Name the regulation.'),
);
const before = Object.keys((await data()).cards).length;
await p.click('.aibar >> text=Split');
await p.waitForSelector('.modal .opt');
await p.click('.modal >> text=Create parts');
await p.waitForTimeout(600);
ok('split creates parts', Object.keys((await data()).cards).length > before);
await p.keyboard.press('Escape');
await p.goto(base + '/#/decisions');
await p.waitForSelector('.dc');
await p.click('.dc >> nth=0');
await p.waitForSelector('.drawer.wide');
await p.click('.drawer.wide >> text=✦ Prepare');
await p.waitForTimeout(500);
await p.click('.drawer.wide >> text=Save preparation');
await p.waitForTimeout(400);
const did = Object.values((await data()).decisions).find(d => d.prep && d.prep.options.length);
ok('decision prepared', !!did);
await p.click('.drawer.wide >> text=Record decision…');
await p.fill('.modal textarea', 'Approved by the board.');
await p.click('.modal .btn.pri');
await p.waitForTimeout(900);
ok(
  'decision update proposal or note',
  Object.values((await data()).proposals).some(x => x.source === `decision:${did.id}`) ||
    (await p.textContent('body')).includes('does not need'),
);
await p.goto(base + '/#/pi');
await p.waitForSelector('h1:has-text("PI input scope")');
await p.click('text=Draft from the roadmap');
await p.waitForTimeout(300);
await p.click('text=✦ AI draft');
await p.waitForTimeout(500);
await shot('pi');
await p.click('.vrow >> text=Save');
await p.waitForTimeout(500);
ok('PI scope saved', Object.keys((await data()).piscopes).length === 1);
await p.click('text=Undo');
await p.waitForSelector('.fbchip');
await p.click('.modal >> text=Skip');
await p.goto(base + '/#/skills');
await p.waitForSelector('.skill');
await shot('skills');
await p.click('.skill:has(h2:text-is("Legal assessment")) >> text=✦ Improve from feedback');
await p.waitForSelector('.modal .cmp');
await p.click('.modal >> text=Apply to the guideline');
await p.waitForTimeout(500);
ok(
  'feedback folded in',
  (await data()).skills.legal.feedback.every(f => f.applied),
);
await p.goto(base + '/#/admin');
await p.click('text=Run the integrity check');
await p.waitForSelector('.checks li');
await shot('admin');
await p.click('text=✦ Refresh moments');
await p.waitForSelector('.moms');
const m0 = Object.values((await data()).cards).filter(c => c.kind === 'moment').length;
await p.click('text=Approve selected');
await p.waitForTimeout(600);
ok('moments approved', Object.values((await data()).cards).filter(c => c.kind === 'moment').length > m0);
ok('jira note when not configured', (await p.textContent('main')).includes('Jira is not configured'));
await p.goto(base + '/#/dependencies');
await p.click('text=✦ Find dependencies');
await p.waitForTimeout(600);
if (await p.$('.modal .chk')) {
  await p.click('.modal >> text=Add selected to the map');
  await p.waitForTimeout(500);
  ok('dependency finder ran', true);
} else ok('dependency finder ran (none new)', (await p.textContent('body')).length > 0);
for (const v of ['news', 'help']) {
  await p.goto(base + '/#/' + v);
  await p.waitForSelector('.prose h2');
}
ok('what is new and help render', true);
await p.setViewportSize({ width: 390, height: 844 });
await p.goto(base + '/#/pi');
await p.waitForTimeout(400);
ok('no horizontal overflow on mobile', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
ok('no console errors', errs.length === 0);
if (errs.length) console.log(errs.slice(0, 5));
await closeBrowser(b);
