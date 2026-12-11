/* Browser sandbox (in-page backend, no server): node tests/e2e/demo.mjs http://localhost:8765/sandbox.html [screenshotDir] */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const url = process.argv[2] || 'http://localhost:8765/demo.html',
  shots = process.argv[3];
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1366, height: 860 } });
const errs = [];
p.on('pageerror', e => errs.push(e.message));
p.on('console', m => m.type() === 'error' && errs.push(m.text()));
const ok = (n, c) => {
  console.log((c ? 'ok   ' : 'FAIL ') + n);
  if (!c) process.exitCode = 1;
};
await p.goto(url + '#/roadmap');
await p.waitForSelector('.card');
ok('sample roadmap loads in the page', (await p.$$('.card')).length > 10);
ok('sandbox banner shown', (await p.textContent('.demo-bar')).includes('AI and Jira are off'));
await p.click('.ct:has-text("Certificate authority integration")');
await p.waitForSelector('.drawer');
await p.fill('#cd-title', 'Certificate authority integration v2');
await p.keyboard.press('Tab');
await p.waitForTimeout(500);
ok('edit saves without a name prompt', !!(await p.$('.card:has-text("Certificate authority integration v2")')));
const sel = await p.$('.drawer select');
const opts = await sel.$$eval('option', o => o.map(x => x.value));
await sel.selectOption(opts[opts.indexOf(await sel.inputValue()) + 2]);
await p.waitForSelector('.modal .impact, .modal textarea[name=r]');
ok('move shows the impact', (await p.$$('.modal .impact li')).length >= 1);
if (shots) await p.screenshot({ path: shots + '/demo-move.png' });
await p.fill('.modal textarea[name=r]', 'Contract signed later');
await p.click('.modal .btn.pri');
await p.waitForTimeout(600);
await p.keyboard.press('Escape');
await p.goto(url + '#/log');
await p.waitForSelector('.log li');
ok('log records the move as Visitor', (await p.textContent('.log')).includes('Contract signed later'));
await p.goto(url + '#/admin');
await p.waitForTimeout(500);
ok('admin screen open', (await p.textContent('main')).includes('Snapshots'));
const [dl] = await Promise.all([
  p.waitForEvent('download', { timeout: 5000 }).catch(() => null),
  p.click('a[href*="export.json"]'),
]);
ok('workspace export downloads', !!dl);
await p.goto(url + '#/roadmap');
await p.reload();
await p.waitForSelector('.card');
ok(
  'reload starts again from the sample',
  (await p.textContent('body')).includes('Certificate authority integration') &&
    !(await p.textContent('body')).includes('integration v2'),
);
await p.goto(url + '#/concepts');
await p.waitForSelector('.ccard');
await p.click('.ccard >> nth=0', { position: { x: 60, y: 120 } });
await p.waitForSelector('.tabs');
ok('a concept card opens the concept page', (await p.textContent('main')).includes('Executive summary'));
await p.click('.tabs button:has-text("One-pager")');
await p.waitForTimeout(300);
ok('the concept one-pager renders', (await p.textContent('main')).includes('What it gives'));
await p.goto(url + '#/pigoals');
await p.waitForSelector('.pg-row');
ok('PI goals show the current PI with its goals', (await p.$$('.pg-row')).length === 3);
await p.click('.pg-row >> nth=1 >> button:has-text("Close")');
await p.click('.modal label:has-text("Achieved")');
await p.click('.modal button:has-text("Close goal")');
await p.waitForSelector('.pg-row.closed');
ok('a goal can be closed with its outcome', (await p.textContent('.pg-sum')).includes('1 achieved'));
await p.click('button[aria-label="Next PI"]');
await p.waitForSelector('.pg-free');
ok('the next PI lists items not linked to a goal', (await p.textContent('.pg-free summary')).includes('not linked'));
await p.click('button:has-text("+ Goal")');
await p.fill('.modal input', 'Smart charging pilot');
await p.click('.modal .chk:has-text("Smart charging optimiser") input');
await p.click('.modal button:has-text("Add goal")');
await p.waitForTimeout(400);
ok('a new goal takes an unassigned item', (await p.$$('.pg-row')).length === 2);
await p.click('button:has-text("Set dates")');
await p.fill('.modal input[type=date] >> nth=0', '2027-01-08');
await p.fill('.modal input >> nth=2', 'PI 27.1');
await p.click('.modal button:has-text("Save dates")');
await p.waitForTimeout(300);
ok('a PI can run on its own dates', (await p.textContent('.pigoals .hint')).includes('PI 27.1 · Jan 8, 2027'));
if (shots) await p.screenshot({ path: shots + '/pigoals.png' });
ok('no console errors', !errs.length);
if (errs.length) console.log(errs);
await b.close();
