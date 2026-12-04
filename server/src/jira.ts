import type { Card } from '@vantage/shared';
import { qLabel, syncField } from '@vantage/shared';
import type { Store } from './store.js';
import { WriteError } from './store.js';
/** Jira Cloud (REST v3) on the server; the API token never reaches the browser.
 *  Export: the items of a quarter become issues (key stored on the item); prerequisites become “Blocks” links.
 *  Sync (both ways, on demand or every JIRA_SYNC_MINUTES): status comes from Jira; the title is merged three-way against the
 *  last agreed value — a change on one side wins, a change on both sides is kept as a conflict for a person to resolve. */
export interface JiraCfg {
  base: string;
  email: string;
  token: string;
  project: string;
  issueType: string;
  linkType?: string;
}
export const jiraOn = (c: JiraCfg) => !!(c.base && c.email && c.token && c.project);
async function jira<T>(c: JiraCfg, method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`${c.base.replace(/\/$/, '')}/rest/api/3/${path}`, {
    method,
    headers: {
      authorization: `Basic ${Buffer.from(`${c.email}:${c.token}`).toString('base64')}`,
      accept: 'application/json',
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  if (!r.ok) throw new WriteError(502, `Jira ${r.status}: ${t.slice(0, 200)}`);
  return (t ? JSON.parse(t) : {}) as T;
}
const need = (c: JiraCfg) => {
  if (!jiraOn(c))
    throw new WriteError(
      503,
      'Jira is not configured on the server (JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN, JIRA_PROJECT).',
    );
};
const para = (t: string) => ({ type: 'paragraph', content: t ? [{ type: 'text', text: t }] : [] });
const bullets = (xs: string[]) => ({
  type: 'bulletList',
  content: xs.map(x => ({ type: 'listItem', content: [para(x)] })),
});
const adf = (c: Card) => ({
  type: 'doc',
  version: 1,
  content: [
    para(c.spec.goal || c.title),
    ...(c.spec.why ? [para(`Why: ${c.spec.why}`)] : []),
    ...(c.spec.ac.length ? [para('Acceptance criteria:'), bullets(c.spec.ac.filter(x => !/^##\s/.test(x)))] : []),
    para(`Planned: ${qLabel(c.q)} · managed in Vantage`),
  ],
});
const dueOf = (q: string) => {
  const y = 2000 + +q.slice(0, 2),
    m = +q[3] * 3;
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const STATUS_OF: Record<string, Card['status']> = { new: 'backlog', indeterminate: 'dev', done: 'done' };
const nowIso = () => new Date().toISOString();
const cardsOf = (store: Store) => store.list('cards').map(x => x as unknown as Card);
const put = (store: Store, id: string, set: Partial<Card>, reason: string | undefined, by: string) => {
  const cur = store.get('cards', id)!;
  store.update(
    'cards',
    id,
    { baseRev: cur.rev, base: {}, set: set as Record<string, unknown>, force: Object.keys(set), reason },
    by,
  );
};
type Issue = { fields: { summary: string; status: { name: string; statusCategory: { key: string } } } };

/** prerequisites → “Blocks” links (prerequisite blocks the dependent item); each link is created once */
async function linkPrereqs(c: JiraCfg, store: Store, card: Card, by: string) {
  if (!card.jira?.key) return 0;
  const all = new Map(cardsOf(store).map(x => [x.id, x]));
  const done = new Set(card.jira.links || []);
  let n = 0;
  for (const pid of card.prereqs) {
    const k = all.get(pid)?.jira?.key;
    if (!k || done.has(k)) continue;
    await jira(c, 'POST', 'issueLink', {
      type: { name: c.linkType || 'Blocks' },
      outwardIssue: { key: k },
      inwardIssue: { key: card.jira.key },
    });
    done.add(k);
    n++;
  }
  if (n) {
    const cur = store.get('cards', card.id) as unknown as Card;
    put(store, card.id, { jira: { ...cur.jira!, links: [...done] } }, undefined, by);
  }
  return n;
}
async function syncOne(c: JiraCfg, store: Store, id: string, by: string): Promise<'none' | 'changed' | 'conflict'> {
  const card = store.get('cards', id) as unknown as Card;
  const key = card.jira!.key;
  const i = await jira<Issue>(c, 'GET', `issue/${key}?fields=summary,status`);
  const cat = i.fields.status.statusCategory.key;
  const base = card.jira!.base;
  const set: Partial<Card> = {};
  const why: string[] = [];
  let conflict = card.jira!.conflict;
  let agreed = base?.title;
  const t = syncField(base?.title, card.title, i.fields.summary);
  if (t.action === 'push') {
    await jira(c, 'PUT', `issue/${key}`, { fields: { summary: card.title } });
    agreed = card.title;
    conflict = undefined;
    why.push('title sent to Jira');
  } else if (t.action === 'take') {
    set.title = t.value;
    agreed = t.value;
    conflict = undefined;
    why.push('title from Jira');
  } else if (t.action === 'conflict') {
    if (!conflict || conflict.vantage !== card.title || conflict.jira !== i.fields.summary) {
      conflict = { vantage: card.title, jira: i.fields.summary, at: nowIso() };
      why.push('title changed on both sides — a person decides');
    }
  } else {
    agreed = card.title;
    conflict = undefined;
  }
  // status: Jira leads; a change there since the last sync moves the item (blocked items stay blocked until someone unblocks them)
  const st = STATUS_OF[cat];
  if (st && cat !== base?.cat && st !== card.status && card.status !== 'blocked') {
    set.status = st;
    why.push(`status ${i.fields.status.name}`);
  }
  set.jira = { ...card.jira!, syncedAt: nowIso(), base: { title: agreed ?? '', cat }, conflict };
  if (!conflict) delete set.jira.conflict;
  if (agreed === undefined) set.jira.base = undefined;
  put(store, id, set, why.length ? `Jira ${key}: ${why.join('; ')}` : undefined, by);
  return conflict && t.action === 'conflict' ? 'conflict' : why.length ? 'changed' : 'none';
}
export async function jiraExport(c: JiraCfg, store: Store, q: string, by: string) {
  need(c);
  const list = cardsOf(store).filter(x => x.q === q && x.kind !== 'moment');
  let created = 0,
    updated = 0,
    links = 0,
    conflicts = 0;
  for (const card of list) {
    const fields = { description: adf(card), duedate: dueOf(card.q), labels: ['vantage', `q-${card.q}`] };
    if (card.jira?.key) {
      await jira(c, 'PUT', `issue/${card.jira.key}`, { fields });
      if ((await syncOne(c, store, card.id, by)) === 'conflict') conflicts++;
      updated++;
    } else {
      const r = await jira<{ key: string }>(c, 'POST', 'issue', {
        fields: { ...fields, summary: card.title, project: { key: c.project }, issuetype: { name: c.issueType } },
      });
      created++;
      put(
        store,
        card.id,
        { jira: { key: r.key, syncedAt: nowIso(), base: { title: card.title, cat: 'new' }, links: [] } },
        `Exported to Jira as ${r.key}`,
        by,
      );
    }
  }
  for (const card of cardsOf(store).filter(x => x.q === q && x.jira?.key))
    links += await linkPrereqs(c, store, card, by);
  return { created, updated, links, conflicts, total: list.length };
}
export async function jiraSync(c: JiraCfg, store: Store, by: string) {
  need(c);
  const linked = cardsOf(store).filter(x => x.jira?.key);
  let changed = 0,
    conflicts = 0,
    links = 0;
  for (const card of linked) {
    const r = await syncOne(c, store, card.id, by);
    if (r === 'changed') changed++;
    if (r === 'conflict') conflicts++;
  }
  for (const card of cardsOf(store).filter(x => x.jira?.key)) links += await linkPrereqs(c, store, card, by);
  return {
    checked: linked.length,
    changed,
    conflicts,
    links,
    open: cardsOf(store).filter(x => x.jira?.conflict).length,
  };
}
/** a person resolves a title conflict: keep the Vantage title (sent to Jira) or take the Jira title */
export async function jiraResolve(c: JiraCfg, store: Store, id: string, keep: 'vantage' | 'jira', by: string) {
  need(c);
  const card = store.get('cards', id) as unknown as Card | undefined;
  if (!card?.jira?.conflict) throw new WriteError(404, 'No Jira conflict on this item.');
  const k = card.jira.conflict;
  const title = keep === 'vantage' ? card.title : k.jira;
  if (keep === 'vantage') await jira(c, 'PUT', `issue/${card.jira.key}`, { fields: { summary: title } });
  const { conflict: _x, ...rest } = card.jira;
  put(
    store,
    id,
    {
      ...(keep === 'jira' ? { title } : {}),
      jira: { ...rest, base: { title, cat: rest.base?.cat || '' }, syncedAt: nowIso() },
    },
    `Jira ${card.jira.key}: conflict resolved — kept the ${keep === 'vantage' ? 'Vantage' : 'Jira'} title`,
    by,
  );
  return { ok: true, title };
}
/** background sync every n minutes; one run at a time; failures go to the log */
export function startJiraSync(c: JiraCfg, store: Store, minutes: number) {
  if (!jiraOn(c) || !(minutes > 0)) return () => {};
  let busy = false;
  const t = setInterval(
    async () => {
      if (busy) return;
      busy = true;
      try {
        const r = await jiraSync(c, store, 'Jira sync');
        if (r.changed || r.conflicts)
          store.logSystem('Jira sync', 'Jira sync', `${r.changed} changed, ${r.conflicts} conflict(s)`);
      } catch (e) {
        store.logSystem('Jira sync', 'Jira sync failed', (e as Error).message.slice(0, 300));
      } finally {
        busy = false;
      }
    },
    Math.max(1, minutes) * 60_000,
  );
  t.unref?.();
  return () => clearInterval(t);
}
/** kept for compatibility: import = sync */
export const jiraImport = jiraSync;
