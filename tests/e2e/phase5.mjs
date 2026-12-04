/* Phase 5 browser checks: node tests/e2e/phase5.mjs http://localhost:8080 [screenshotDir] (fresh sample workspace, admin password "test", AI_PROVIDER=mock) */
import { closeBrowser } from './cov.mjs';
import { createRequire } from 'node:module';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] || 'http://localhost:8080',
  shots = process.argv[3];
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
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
const data = async () => (await (await p.request.get(base + '/api/data')).json()).cols;
await p.goto(base + '/#/roadmap');
await p.waitForSelector('.ct');
await p.click('text=Admin login');
await p.fill('.modal input[name=p]', 'test');
await p.click('.modal .btn.pri');
await p.waitForTimeout(600);
await p.goto(base + '/#/admin');
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('text=Download JSON')]);
const file = path.join(mkdtempSync(path.join(tmpdir(), 'vx-')), 'ws.json');
await dl.saveAs(file);
const ws = JSON.parse((await import('node:fs')).readFileSync(file, 'utf8'));
ok('JSON export downloaded', ws.format === 'vantage-workspace' && Object.keys(ws.cols.cards).length > 10);
delete ws.cols.cards.c14;
ws.cols.cards.c13.concepts.push('ghost');
writeFileSync(file, JSON.stringify(ws));
await p.setInputFiles('.filebtn input', file);
await p.waitForSelector('.imprep');
ok('import check shows a warning for the broken link', (await p.textContent('.imprep')).includes('missing concept'));
if (shots) await p.screenshot({ path: `${shots}/import.png` });
await p.click('.imprep >> text=Import…');
await p.click('.modal >> text=Replace the workspace');
await p.waitForTimeout(800);
ok('workspace replaced', !(await data()).cards.c14 && !!(await data()).cards.c13);
await p.goto(base + '/#/roadmap');
await p.waitForTimeout(500);
ok('roadmap shows the imported data', !(await p.$('.ct:has-text("Loyalty tiers")')));
await p.goto(base + '/#/concepts/plugcharge');
await p.waitForSelector('.chead');
const [d2] = await Promise.all([p.waitForEvent('download'), p.click('.chead >> text=Export HTML')]);
const html = (await import('node:fs')).readFileSync(await d2.path(), 'utf8');
ok('concept export downloaded', html.includes('Plug &amp; Charge') && !html.includes('<script'));
if (shots) {
  const q = await ctx.newPage();
  await q.setContent(html);
  await q.screenshot({ path: `${shots}/concept-export.png`, fullPage: false });
  await q.close();
}
ok('no console errors', errs.length === 0);
if (errs.length) console.log(errs.slice(0, 5));
await closeBrowser(b);
