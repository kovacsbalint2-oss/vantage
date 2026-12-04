import { describe, it, expect } from 'vitest';
import { escapeHtml, htmlDocument, slug } from '../web/src/lib/files.js';

describe('web file helpers', () => {
  it('escapes everything HTML could interpret', () => {
    expect(escapeHtml(`<a href="x" title='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(42)).toBe('42');
  });
  it('makes file names from titles', () => {
    expect(slug('Plug & Charge: v2!', 'x')).toBe('plug-charge-v2');
    expect(slug('—', 'card-1')).toBe('card-1');
  });
  it('wraps a body into a standalone document with an escaped title', () => {
    const d = htmlDocument('<PI>', '<p>body</p>');
    expect(d.startsWith('<!doctype html>')).toBe(true);
    expect(d).toContain('<title>&lt;PI&gt;</title>');
    expect(d).toContain('<p>body</p>');
  });
});
