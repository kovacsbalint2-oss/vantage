/* Turns web/dist-demo into one self-contained web/dist-demo/sandbox.html (scripts and styles inlined), so any static host can serve it. */
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const dir = process.argv[2] || 'web/dist-demo';
let html = readFileSync(path.join(dir, 'demo.html'), 'utf8');
html = html.replace(
  /<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/g,
  (_, f) => `<style>${readFileSync(path.join(dir, f), 'utf8')}</style>`,
);
html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/g, (_, f) => {
  const js = readFileSync(path.join(dir, f), 'utf8').replace(/<\/script/gi, '<\\/script');
  return `<script type="module">${js}</script>`;
});
html = html.replace(/<link rel="modulepreload"[^>]*>/g, '');
writeFileSync(path.join(dir, 'sandbox.html'), html);
console.log('sandbox.html', Math.round(html.length / 1024), 'KB');
