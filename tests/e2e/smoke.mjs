/* Browser smoke test against a running server: node tests/e2e/smoke.mjs http://localhost:8080 [screenshotDir] */
import { closeBrowser } from './cov.mjs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // npm i -D playwright && npx playwright install chromium
const base = process.argv[2] || 'http://localhost:8080',
  shots = process.argv[3];
const b = await chromium.launch();
const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
const errs = [];
p.on('pageerror', e => errs.push(e.message));
p.on('console', m => {
  if (m.type() === 'error') errs.push(m.text());
});
const ok = (n, c) => {
  console.log((c ? 'ok   ' : 'FAIL ') + n);
  if (!c) process.exitCode = 1;
};
await p.goto(base + '/#/roadmap');
await p.waitForSelector('.card');
ok('roadmap renders cards', (await p.$$('.card')).length > 10);
if (shots) await p.screenshot({ path: shots + '/roadmap.png' });
// first change asks for the name
await p.click('.ct:has-text("Certificate authority integration")');
await p.waitForSelector('.drawer');
await p.fill('#cd-title', 'Certificate authority integration v2');
await p.keyboard.press('Tab');
await p.waitForSelector('.modal input[name=n]');
await p.fill('.modal input[name=n]', 'Tester');
await p.click('.modal .btn.pri');
await p.waitForTimeout(400);
// the blur save ran before the name was given: save again
await p.fill('#cd-title', 'Certificate authority integration v3');
await p.keyboard.press('Tab');
await p.waitForTimeout(500);
ok('title saved', (await p.textContent('.card:has-text("Certificate authority integration v3")')) !== null);
if (shots) await p.screenshot({ path: shots + '/drawer.png' });
// move with impact: change quarter in the drawer
const sel = await p.$('.drawer select');
const opts = await sel.$$eval('option', o => o.map(x => x.value));
const cur = await sel.inputValue();
await sel.selectOption(opts[opts.indexOf(cur) + 2]);
await p.waitForSelector('.modal .impact, .modal textarea[name=r]');
ok('impact analysis lists dependents', (await p.$$('.modal .impact li')).length >= 1);
if (shots) await p.screenshot({ path: shots + '/move.png' });
await p.fill('.modal textarea[name=r]', 'Authority contract signed later');
await p.click('.modal .btn.pri');
await p.waitForTimeout(600);
await p.keyboard.press('Escape');
await p.goto(base + '/#/log');
await p.waitForSelector('.log li');
ok('log shows the move with its reason', (await p.textContent('.log')).includes('Authority contract signed later'));
if (shots) await p.screenshot({ path: shots + '/log.png' });
// search
await p.keyboard.press('/');
await p.fill('.search-p input', 'fleet');
await p.waitForTimeout(200);
ok('search finds items', (await p.$$('.srl li')).length >= 2);
await p.keyboard.press('Escape');
// admin
await p.click('text=Admin login');
await p.fill('.modal input[name=p]', 'test');
await p.click('.modal .btn.pri');
await p.waitForTimeout(500);
ok('admin login', (await p.textContent('.who')).startsWith('Admin'));
await p.goto(base + '/#/strategy');
await p.waitForSelector('.vision');
if (shots) await p.screenshot({ path: shots + '/strategy.png' });
const m = await (await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true })).newPage();
await m.goto(base + '/#/roadmap');
await m.waitForSelector('.card');
ok(
  'no horizontal page scroll on a phone',
  await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
);
if (shots) await m.screenshot({ path: shots + '/mobile.png' });
ok('no console errors', !errs.length);
if (errs.length) console.log(errs);
await closeBrowser(b);
