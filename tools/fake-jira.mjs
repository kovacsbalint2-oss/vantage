// Minimal stand-in for the Jira Cloud REST endpoints Vantage uses — for demos only.
import { createServer } from 'node:http';
const issues = {}; let n = 100;
createServer((req, res) => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => { res.setHeader('content-type', 'application/json');
  if (req.method === 'POST' && req.url === '/rest/api/3/issue') { const k = `EV-${++n}`; issues[k] = JSON.parse(b).fields.summary; res.end(JSON.stringify({ key: k })); return; }
  const m = /issue\/(EV-\d+)/.exec(req.url || ''); if (m && req.method === 'PUT') { res.statusCode = 204; res.end(); return; }
  if (m) { res.end(JSON.stringify({ fields: { summary: issues[m[1]], status: { name: 'In Progress', statusCategory: { key: 'indeterminate' } } } })); return; }
  res.end('{}'); }); }).listen(+process.argv[2]);
