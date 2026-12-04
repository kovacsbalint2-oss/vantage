/* Accounts browser check: server with AUTH_MODE=accounts ADMIN_EMAIL=boss@example.com ADMIN_PASSWORD=admin-password; node tests/e2e/accounts.mjs http://localhost:8080 [screenshotDir] */
import { closeBrowser } from './cov.mjs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] || 'http://localhost:8080',
  shots = process.argv[3];
const b = await chromium.launch();
const errs = [];
const ok = (n, c) => {
  console.log((c ? 'ok   ' : 'FAIL ') + n);
  if (!c) process.exitCode = 1;
};
const page = async () => {
  const ctx = await b.newContext({
    viewport: { width: 1300, height: 860 },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => {
    if (m.type() === 'error' && !/401/.test(m.text())) errs.push(m.text());
  });
  return p;
};
const p = await page();
await p.goto(base + '/#/roadmap');
await p.waitForSelector('.signin');
if (shots) await p.screenshot({ path: `${shots}/signin.png` });
ok('sign-in page first, no data', !(await p.$('.ct')));
await p.fill('input[name=e]', 'boss@example.com');
await p.fill('input[name=p]', 'wrong-one');
await p.click('.signin .btn.pri');
await p.waitForSelector('.signin [role=alert]');
ok('wrong password explained', (await p.textContent('[role=alert]')).includes('Wrong'));
await p.fill('input[name=p]', 'admin-password');
await p.click('.signin .btn.pri');
await p.waitForSelector('.top .who');
ok('signed in as admin', (await p.textContent('.top .who')).includes('Admin: boss'));
await p.goto(base + '/#/admin');
await p.click('text=+ Account');
await p.fill('.modal input[name=e]', 'eva@example.com');
await p.fill('.modal input[name=n]', 'Eva');
await p.click('.modal .btn.pri');
await p.waitForSelector('.pwbox code');
const temp = (await p.textContent('.pwbox code')).trim();
await p.click('.modal >> text=Done');
ok('account created with a temporary password', temp.length > 8);
const q = await page();
await q.goto(base + '/');
await q.fill('input[name=e]', 'eva@example.com');
await q.fill('input[name=p]', temp);
await q.click('.signin .btn.pri');
await q.waitForSelector('.modal h3:has-text("Choose your own password")');
ok('temporary password must be replaced', true);
await q.fill('.modal input[name=c]', temp);
await q.fill('.modal input[name=n]', 'eva-new-password-1');
await q.fill('.modal input[name=n2]', 'eva-new-password-1');
await q.click('.modal .btn.pri');
await q.waitForTimeout(600);
ok(
  'editor works under her own name',
  (await q.textContent('.top .who')).trim() === 'Eva' && !(await q.$('text=Admin login')),
);
await q.goto(base + '/#/roadmap');
await q.click('.ct >> nth=0');
await q.waitForSelector('.drawer');
await q.fill('#cd-title', 'Edited by Eva');
await q.keyboard.press('Tab');
await q.waitForTimeout(500);
const log = await (await q.request.get(base + '/api/log')).json();
ok('log names the account', JSON.stringify(log).includes('Eva'));
await p.reload();
await p.waitForSelector('.xtab');
await p.click('.xtab tr:has-text("eva@example.com") >> text=Disable');
await p.waitForTimeout(500);
await q.goto(base + '/#/strategy');
await q.waitForTimeout(5000);
ok('disabled account is signed out', !!(await q.$('.signin')));
await p.click('.top .who');
await p.click('.modal >> text=Sign out');
await p.waitForSelector('.signin');
ok('sign out', true);
await p.setViewportSize({ width: 390, height: 844 });
ok('sign-in fits a phone', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
ok('no console errors', errs.length === 0);
if (errs.length) console.log(errs.slice(0, 5));
await closeBrowser(b);
