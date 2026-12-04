/* Phase 4 browser checks: node tests/e2e/phase4.mjs http://localhost:8080 [screenshotDir] (fresh sample workspace, admin password "test", AI_PROVIDER=mock) */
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
ok('roadmap shows an external-dependency flag', (await p.$$('.xflag')).length >= 1);
await p.click('text=Admin login');
await p.fill('.modal input[name=p]', 'test');
await p.click('.modal .btn.pri');
await p.waitForTimeout(600);
await p.goto(base + '/#/dependencies');
await p.click('.tabs button:has-text("External")');
await p.waitForSelector('.xtab');
await shot('ext-list');
ok('external list has the sample rows', (await p.$$('.xtab tbody tr')).length === 3);
await p.click('.chipbtn:has-text("Timing conflict")');
ok('timing-conflict filter', (await p.$$('.xtab tbody tr')).length >= 1);
await p.click('.chipbtn:has-text("Timing conflict")');
await p.click('.xtab tr:has-text("Contract certificates")');
await p.waitForSelector('.extf');
await p.click('.extf >> text=✦ Propose exposure');
await p.waitForSelector('.extf >> text=Use the proposal');
await shot('ext-detail');
await p.click('.extf >> text=Use the proposal');
await p.click('.extf .btn.pri');
await p.waitForTimeout(500);
ok(
  'exposure set by a person with a reason',
  (await data()).extdeps.x1.exposure === 'high' && (await data()).extdeps.x1.exposureWhy.length > 5,
);
await p.click('.xbar >> text=+ External dependency');
await p.click('.extf .btn.pri');
await p.waitForTimeout(200);
ok('name required', !!(await p.$('.extf')));
await p.fill('.extf input >> nth=0', 'Payment licence');
await p.click('.extf label.chk:has-text("High") input');
await p.click('.extf .btn.pri');
await p.waitForTimeout(200);
ok('reason required for exposure', !!(await p.$('.extf')));
await p.fill('.extf .expo textarea', 'No other licence holder.');
await p.click('.extf .btn.pri');
await p.waitForTimeout(500);
ok('new external dependency saved', Object.keys((await data()).extdeps).length === 4);
await p.goto(base + '/#/admin');
await p.click('text=Design system for mockups…');
await p.fill('.modal input >> nth=1', 'Acme DS');
await p.fill('.modal textarea', 'Rounded cards, one primary button.');
await p.fill('.modal .dsgrid input:not([type=color]) >> nth=0', '#0057ff');
await p.click('.modal >> text=Save design system');
await p.waitForTimeout(500);
ok('design system saved', (await data()).settings.design?.name === 'Acme DS');
await p.goto(base + '/#/concepts');
await p.waitForSelector('.ccard');
await p.click('.ccard a:has-text("Plug & Charge")');
await p.waitForSelector('.chead');
await p.click('.tabs button:has-text("Proposed solution")');
await p.click('.el >> nth=0 >> text=Mockup');
await p.check('.modal input[name=c]');
await p.click('.modal .btn.ai');
await p.waitForSelector('.modal .mk');
await shot('mockup');
await p.click('.modal >> text=Keep on the concept');
await p.waitForSelector('.mkthumb');
ok('mockup kept, marked AI', (await data()).concepts.plugcharge.mockups[0].ai === true);
await p.click('.mkthumb');
await p.click('.modal >> text=✓ Reviewed, OK');
await p.waitForTimeout(400);
ok('mockup reviewed', (await data()).concepts.plugcharge.mockups[0].ai === false);
await p.click('.tabs button:has-text("One-pager")');
await p.click('text=✦ Generate with AI');
await p.waitForSelector('.opbar .prov');
await shot('onepager');
await p.click('.opbar >> text=✓ Reviewed, OK');
await p.waitForTimeout(400);
ok('one-pager accepted', (await data()).concepts.plugcharge.onepager.ai === false);
await p.goto(base + '/#/concepts');
await p.click('text=✦ From a text');
await p.fill('.modal textarea', 'Home charging\nCharge at home for less\nWallbox\nTariff');
await p.click('.modal .btn.ai');
await p.waitForSelector('.modal >> text=Create the concept');
await p.click('.modal >> text=Create the concept');
await p.waitForSelector('.chead');
ok(
  'concept created from text',
  Object.values((await data()).concepts).some(c => c.title === 'Home charging'),
);
await p.goto(base + '/#/strategy');
await p.click('text=✦ Derive capabilities >> nth=0');
await p.waitForSelector('.modal .opt');
await p.click('.modal >> text=Add selected');
await p.waitForTimeout(600);
ok(
  'capabilities derived',
  Object.values((await data()).cards).filter(c => (c.ai || []).includes('spec.why')).length >= 2,
);
await p.goto(base + '/#/roadmap');
await p.click('.ct:has-text("Loyalty tiers")');
await p.waitForSelector('.drawer');
await p.click('.drawer >> text=record an exception with a reason');
await p.fill('.modal textarea', 'Retention test agreed with sales.');
await p.click('.modal .btn.pri');
await p.waitForTimeout(400);
ok(
  'off-strategy exception recorded',
  (await data()).cards.c14.exception?.reason === 'Retention test agreed with sales.',
);
await p.click('.drawer >> text=Agent spec');
await p.waitForSelector('.mdout');
ok('agent spec rendered', (await p.inputValue('.mdout')).includes('Off strategy by decision'));
await shot('agentspec');
await p.click('.modal >> text=Close');
await p.setViewportSize({ width: 390, height: 844 });
for (const v of ['#/dependencies', '#/concepts/plugcharge']) {
  await p.goto(base + '/' + v);
  await p.waitForTimeout(400);
  ok(
    `no horizontal overflow on mobile ${v}`,
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
  );
}
ok('no console errors', errs.length === 0);
if (errs.length) console.log(errs.slice(0, 5));
await closeBrowser(b);
