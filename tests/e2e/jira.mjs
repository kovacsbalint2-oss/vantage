/* Jira sync browser check: start tools/fake-jira.mjs on 8096 and the server with JIRA_BASE_URL=http://localhost:8096 JIRA_EMAIL=x JIRA_API_TOKEN=x JIRA_PROJECT=EV, then: node tests/e2e/jira.mjs http://localhost:8080 */
import { closeBrowser } from './cov.mjs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] || 'http://localhost:8080',
  jira = process.argv[3] || 'http://localhost:8096';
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
const data = async () => (await (await p.request.get(base + '/api/data')).json()).cols;
await p.goto(base + '/#/roadmap');
await p.waitForSelector('.ct');
await p.click('text=Admin login');
await p.fill('.modal input[name=p]', 'test');
await p.click('.modal .btn.pri');
await p.waitForTimeout(600);
await p.goto(base + '/#/admin');
await p.locator('h2:has-text("Jira")').scrollIntoViewIfNeeded();
const qs = await p.$$eval('h2:has-text("Jira") ~ .vrow select option', os => os.map(o => o.value));
for (const q of qs.slice(0, 2)) {
  await p.selectOption('h2:has-text("Jira") ~ .vrow select', q);
  await p.click('text=Export to Jira');
  await p.waitForTimeout(700);
}
const c4 = (await data()).cards.c04;
ok('exported with a key', /^EV-/.test(c4.jira?.key || ''));
const links = await (await p.request.get(jira + '/test/links')).json();
ok(
  'prerequisite linked as Blocks',
  links.some(([, i]) => i === c4.jira.key),
);
await p.request.post(`${jira}/test/issue/${c4.jira.key}`, {
  data: { summary: 'Renamed in Jira', cat: 'indeterminate' },
});
await p.request.patch(`${base}/api/cards/c04`, {
  headers: { 'x-vantage-name': 'Tester' },
  data: { baseRev: c4.rev, base: { title: c4.title }, set: { title: 'Renamed in Vantage' } },
});
await p.click('text=Sync now');
await p.waitForSelector('.jconf');
ok('conflict listed for a person', (await p.textContent('.jconf')).includes('Renamed in Jira'));
ok('status came from Jira', (await data()).cards.c04.status === 'dev');
await p.goto(base + '/#/roadmap');
await p.click('.ct:has-text("Renamed in Vantage")');
await p.waitForSelector('.drawer .jconf');
await p.click('.drawer >> text=Keep the Vantage title');
await p.waitForTimeout(600);
const after = await (await p.request.get(`${jira}/rest/api/3/issue/${c4.jira.key}`)).json();
ok(
  'Vantage title sent to Jira',
  after.fields.summary === 'Renamed in Vantage' && !(await data()).cards.c04.jira.conflict,
);
ok('no console errors', errs.length === 0);
if (errs.length) console.log(errs.slice(0, 5));
await closeBrowser(b);
