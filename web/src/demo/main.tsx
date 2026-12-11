import { install } from './backend';
install();
/* no server to stream events from: the app polls the in-page backend instead */
(window as { EventSource?: unknown }).EventSource = undefined;
try {
  if (!localStorage.getItem('vantage-name')) localStorage.setItem('vantage-name', 'Visitor');
} catch {
  /* storage blocked: the app asks for a name */
}
const bar = document.createElement('div');
bar.className = 'demo-bar';
bar.setAttribute('role', 'note');
bar.innerHTML =
  '<b>Sandbox</b><span>Sample data in your browser. AI and Jira are off. Reload to start over.</span><a href="https://github.com/kovacsbalint2-oss/vantage" target="_blank" rel="noopener">Run your own</a><button type="button" aria-label="Hide this note">✕</button>';
bar.querySelector('button')?.addEventListener('click', () => bar.remove());
document.body.prepend(bar);
void import('../main');
