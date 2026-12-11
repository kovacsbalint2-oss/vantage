import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { openApi } from '../server/src/openapi.js';

/* docs/openapi.json is generated from the same schemas the server enforces; this test keeps the committed file current.
   Run `npm run openapi` with UPDATE_OPENAPI=1 to rewrite it. */
describe('OpenAPI description', () => {
  it('matches docs/openapi.json', () => {
    const doc = JSON.stringify(openApi(), null, 2) + '\n';
    const file = new URL('../docs/openapi.json', import.meta.url);
    if (process.env.UPDATE_OPENAPI) writeFileSync(file, doc);
    expect(readFileSync(file, 'utf8')).toBe(doc);
  });
  it('describes every collection with its schema', () => {
    const d = openApi();
    expect(Object.keys(d.components.schemas)).toEqual(expect.arrayContaining(['cards', 'pigoals', 'Patch']));
    expect(d.openapi).toBe('3.1.0');
  });
});
