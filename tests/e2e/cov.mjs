/* Browser test coverage: with an instrumented bundle (COVERAGE=1 build) every page keeps window.__coverage__;
   before the browser closes, it is written to .nyc_output for `nyc report`. Without the variable this does nothing. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
export async function closeBrowser(browser) {
  const out = process.env.E2E_COVERAGE_DIR;
  if (out) {
    mkdirSync(out, { recursive: true });
    for (const ctx of browser.contexts())
      for (const page of ctx.pages()) {
        const cov = await page.evaluate(() => window.__coverage__).catch(() => undefined);
        if (cov) writeFileSync(`${out}/${randomUUID()}.json`, JSON.stringify(cov));
      }
  }
  await browser.close();
}
