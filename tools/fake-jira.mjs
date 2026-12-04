// Minimal stand-in for the Jira Cloud REST endpoints Vantage uses — for demos and browser tests only.
// node tools/fake-jira.mjs <port>; POST /test/issue/<KEY> {"summary","cat"} changes an issue "in Jira".
import { createServer } from 'node:http';
const issues = {};
const links = [];
let n = 100;
createServer((req, res) => {
  let b = '';
  req.on('data', d => {
    b += d;
  });
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    const body = b ? JSON.parse(b) : {};
    if (req.method === 'POST' && req.url === '/rest/api/3/issue') {
      const k = `EV-${++n}`;
      issues[k] = { summary: body.fields.summary, cat: 'new' };
      res.end(JSON.stringify({ key: k }));
      return;
    }
    if (req.method === 'POST' && req.url === '/rest/api/3/issueLink') {
      links.push([body.outwardIssue.key, body.inwardIssue.key]);
      res.statusCode = 201;
      res.end('');
      return;
    }
    const t = /^\/test\/issue\/(EV-\d+)/.exec(req.url || '');
    if (t && issues[t[1]]) {
      Object.assign(issues[t[1]], body);
      res.end(JSON.stringify(issues[t[1]]));
      return;
    }
    if (req.url === '/test/links') {
      res.end(JSON.stringify(links));
      return;
    }
    const m = /issue\/(EV-\d+)/.exec(req.url || '');
    const i = m && issues[m[1]];
    if (i && req.method === 'PUT') {
      if (body.fields?.summary) i.summary = body.fields.summary;
      res.statusCode = 204;
      res.end();
      return;
    }
    if (i) {
      const name = { new: 'To Do', indeterminate: 'In Progress', done: 'Done' }[i.cat];
      res.end(JSON.stringify({ fields: { summary: i.summary, status: { name, statusCategory: { key: i.cat } } } }));
      return;
    }
    res.statusCode = 404;
    res.end('{}');
  });
}).listen(+process.argv[2]);
