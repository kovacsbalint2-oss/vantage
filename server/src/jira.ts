import type { Card } from '@vantage/shared';
import { qLabel } from '@vantage/shared';
import type { Store } from './store.js';
import { WriteError } from './store.js';
/** Jira Cloud (REST v3) on the server; the API token stays on the server. Export: capabilities of a quarter become issues
 *  (created or updated, key stored on the card). Import: title and status of linked issues come back, logged. */
export interface JiraCfg { base: string; email: string; token: string; project: string; issueType: string }
export const jiraOn = (c: JiraCfg) => !!(c.base && c.email && c.token && c.project);
async function jira<T>(c: JiraCfg, method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${c.base.replace(/\/$/, '')}/rest/api/3/${path}`, { method, headers: { authorization: `Basic ${Buffer.from(`${c.email}:${c.token}`).toString('base64')}`, accept: 'application/json', 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); if (!r.ok) throw new WriteError(502, `Jira ${r.status}: ${t.slice(0, 200)}`); return (t ? JSON.parse(t) : {}) as T;
}
const para = (t: string) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] });
const bullets = (xs: string[]) => ({ type: 'bulletList', content: xs.map(x => ({ type: 'listItem', content: [para(x)] })) });
const adf = (c: Card) => ({ type: 'doc', version: 1, content: [para(c.spec.goal || c.title), ...(c.spec.why ? [para(`Why: ${c.spec.why}`)] : []), ...(c.spec.ac.length ? [para('Acceptance criteria:'), bullets(c.spec.ac)] : []), para(`Planned: ${qLabel(c.q)} · managed in Vantage`)] });
const dueOf = (q: string) => { const y = 2000 + +q.slice(0, 2), m = +q[3] * 3; return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
export async function jiraExport(c: JiraCfg, store: Store, q: string, by: string) {
  if (!jiraOn(c)) throw new WriteError(503, 'Jira is not configured on the server (JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN, JIRA_PROJECT).');
  const cards = store.list('cards').map(x => x as unknown as Card).filter(x => x.q === q && x.kind !== 'moment'); let created = 0, updated = 0;
  for (const card of cards) {
    const fields = { summary: card.title, description: adf(card), duedate: dueOf(card.q), labels: ['vantage', `q-${card.q}`] };
    if (card.jira?.key) { await jira(c, 'PUT', `issue/${card.jira.key}`, { fields }); updated++; }
    else { const r = await jira<{ key: string }>(c, 'POST', 'issue', { fields: { ...fields, project: { key: c.project }, issuetype: { name: c.issueType } } }); created++;
      const cur = store.get('cards', card.id)!; store.update('cards', card.id, { baseRev: cur.rev, base: {}, set: { jira: { key: r.key, syncedAt: new Date().toISOString() } }, force: ['jira'], reason: `Exported to Jira as ${r.key}` }, by); }
  }
  return { created, updated, total: cards.length };
}
const STATUS_OF: Record<string, Card['status']> = { new: 'backlog', indeterminate: 'dev', done: 'done' };
export async function jiraImport(c: JiraCfg, store: Store, by: string) {
  if (!jiraOn(c)) throw new WriteError(503, 'Jira is not configured on the server.');
  const linked = store.list('cards').map(x => x as unknown as Card).filter(x => x.jira?.key); let changed = 0;
  for (const card of linked) {
    const i = await jira<{ fields: { summary: string; status: { name: string; statusCategory: { key: string } } } }>(c, 'GET', `issue/${card.jira!.key}?fields=summary,status`);
    const set: Record<string, unknown> = { jira: { key: card.jira!.key, syncedAt: new Date().toISOString() } };
    if (i.fields.summary && i.fields.summary !== card.title) set.title = i.fields.summary;
    const st = STATUS_OF[i.fields.status.statusCategory.key]; if (st && st !== card.status && !(st === 'backlog' && card.status !== 'dev' && card.status !== 'done')) set.status = st;
    const cur = store.get('cards', card.id)!; const real = Object.keys(set).length > 1;
    store.update('cards', card.id, { baseRev: cur.rev, base: {}, set, force: Object.keys(set), reason: real ? `From Jira ${card.jira!.key} (${i.fields.status.name})` : undefined }, by); if (real) changed++;
  }
  return { checked: linked.length, changed };
}
