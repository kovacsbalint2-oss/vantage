import { install } from './backend';
install();
try {
  if (!localStorage.getItem('vantage-name')) localStorage.setItem('vantage-name', 'Visitor');
} catch {
  /* storage blocked: the app asks for a name */
}
const bar = document.createElement('div');
bar.className = 'demo-bar';
bar.setAttribute('role', 'note');
bar.innerHTML =
  '<b>Sandbox</b><span>Everything works on sample data in your browser, except the AI and Jira. Reload to start over.</span><a href="https://github.com/kovacsbalint2-oss/vantage" target="_blank" rel="noopener">Run your own</a>';
document.body.prepend(bar);
void import('../main');
