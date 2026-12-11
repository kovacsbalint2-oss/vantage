/* Browser demo: the real server routes and store run inside the page. fetch('/api/…') is answered here, nothing leaves the browser.
   AI and Jira are off; the visitor is an admin so every screen can be tried. Reloading the page starts again from the sample. */
import { COLLECTIONS, type Collection } from '@vantage/shared';
import { checkRecord } from '@vantage/shared/schema';
import { Store, WriteError } from '../../../server/src/store';
import { seed } from '../../../server/src/seed';
import { reconcileLinks } from '../../../server/src/links';
import { ensureSkills } from '../../../server/src/ai';
import { VERSION } from '../../../server/src/version';
import { registerPlanning } from '../../../server/src/routes/planning';
import { registerExports } from '../../../server/src/routes/exports';
import { registerRecords } from '../../../server/src/routes/records';
import { registerProposals } from '../../../server/src/routes/proposals';
import { registerAdmin } from '../../../server/src/routes/admin';
import type { Ctx } from '../../../server/src/routes/context';

interface Req {
  method: string;
  url: string;
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  headers: Record<string, string>;
  cookies: Record<string, string>;
}
type Handler = (r: Req, rep: Reply) => unknown;
interface Route {
  method: string;
  parts: string[];
  h: Handler;
}

class Reply {
  status = 200;
  headers: Record<string, string> = {};
  body: unknown;
  sent = false;
  code(n: number) {
    this.status = n;
    return this;
  }
  status_(n: number) {
    return this.code(n);
  }
  header(k: string, v: string) {
    this.headers[k.toLowerCase()] = v;
    return this;
  }
  type(v: string) {
    return this.header('content-type', v);
  }
  send(b: unknown) {
    this.body = b;
    this.sent = true;
    return this;
  }
  setCookie() {
    return this;
  }
  clearCookie() {
    return this;
  }
}

const routes: Route[] = [];
const add = (method: string) => (path: string, h: Handler) => routes.push({ method, parts: path.split('/').filter(Boolean), h });
const app = { get: add('GET'), post: add('POST'), put: add('PUT'), patch: add('PATCH'), delete: add('DELETE'), addHook() {}, setErrorHandler() {} };

/** static segments win over parameters, as in Fastify */
function match(method: string, path: string) {
  const segs = path.split('/').filter(Boolean).map(decodeURIComponent);
  let best: { r: Route; params: Record<string, string>; score: number } | undefined;
  for (const r of routes) {
    if (r.method !== method || r.parts.length !== segs.length) continue;
    const params: Record<string, string> = {};
    let score = 0,
      ok = true;
    r.parts.forEach((p, i) => {
      if (p.startsWith(':')) params[p.slice(1)] = segs[i];
      else if (p === segs[i]) score += 1 << (segs.length - i);
      else ok = false;
    });
    if (ok && (!best || score > best.score)) best = { r, params, score };
  }
  return best;
}

const store = new Store('/demo', { validate: checkRecord, afterWrite: reconcileLinks });
seed(store);
ensureSkills(store);
const NAME = 'Visitor';
const isCol = (c: string): c is Collection => (COLLECTIONS as readonly string[]).includes(c);
const who = (r: { headers: Record<string, string> }) => {
  try {
    return decodeURIComponent(r.headers['x-vantage-name'] || '').trim().slice(0, 80) || NAME;
  } catch {
    return NAME;
  }
};
const ctx = {
  app,
  store,
  cfg: { writeAccess: 'all', adminHash: '', secret: '', dataDir: '/demo', seed: 'sample', secureCookie: false },
  ai: { provider: 'off', key: '', model: '', baseUrl: '' },
  jc: { base: '', email: '', token: '', project: '', issueType: 'Epic' },
  users: null,
  userOf: () => undefined,
  role: () => 'admin',
  who,
  writer: (r: Req) => `${who(r)} (admin)`,
  isCol,
} as unknown as Ctx;
app.get('/api/me', async r => ({
  role: 'admin',
  name: who(r),
  writeAccess: 'all',
  version: VERSION,
  ai: false,
  jira: false,
  auth: 'open',
}));
/* sign-in and the AI do not exist in the sandbox: the visitor is always admin */
app.post('/api/login', async () => ({ ok: true }));
app.post('/api/logout', async () => ({ ok: true }));
const aiOff = async () => {
  throw new WriteError(400, 'The AI is switched off in the sandbox. Run your own Vantage with your model key to try it.');
};
app.post('/api/ai/:task', aiOff);
app.post('/api/ai-improve/:task', aiOff);
app.post('/api/skills/:task/feedback', async () => ({ ok: true }));
registerPlanning(ctx);
registerExports(ctx);
registerRecords(ctx);
registerProposals(ctx);
registerAdmin(ctx);

export async function handle(method: string, url: string, body: unknown, headers: Record<string, string>) {
  const u = new URL(url, location.href);
  const m = match(method, u.pathname.replace(/^.*?\/api\//, '/api/'));
  const rep = new Reply();
  if (!m) return { status: 404, headers: {}, body: { error: 'Not available in the browser demo' } };
  const req: Req = {
    method,
    url: u.pathname + u.search,
    params: m.params,
    query: Object.fromEntries(u.searchParams),
    body,
    headers,
    cookies: {},
  };
  try {
    const out = await m.r.h(req, rep);
    return { status: rep.status, headers: rep.headers, body: rep.sent ? rep.body : out };
  } catch (e) {
    if (e instanceof WriteError)
      return { status: e.status, headers: {}, body: { error: e.message, conflicts: e.conflicts, current: e.current } };
    return { status: 500, headers: {}, body: { error: (e as Error).message || 'Error' } };
  }
}

function toResponse(r: { status: number; headers: Record<string, string>; body: unknown }) {
  const isText = typeof r.body === 'string';
  const h = { 'content-type': isText ? r.headers['content-type'] || 'text/plain' : 'application/json', ...r.headers };
  return new Response(isText ? (r.body as string) : JSON.stringify(r.body ?? {}), { status: r.status, headers: h });
}

/** routes every /api call of the app to the in-page backend */
export function install() {
  const real = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!/(^|\/)api\//.test(new URL(url, location.href).pathname)) return real(input, init);
    const hs: Record<string, string> = {};
    new Headers(init?.headers).forEach((v, k) => (hs[k] = v));
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    return toResponse(await handle((init?.method || 'GET').toUpperCase(), url, body, hs));
  };
  /* downloads (<a href="/api/export/…" download>) become blobs */
  document.addEventListener('click', async e => {
    const a = (e.target as Element)?.closest?.('a[href*="/api/"]') as HTMLAnchorElement | null;
    if (!a) return;
    e.preventDefault();
    const r = await window.fetch(a.getAttribute('href') || '');
    const blob = await r.blob();
    const cd = r.headers.get('content-disposition') || '';
    const name = /filename="?([^";]+)/.exec(cd)?.[1] || (a.getAttribute('href') || 'export').split('/').pop()!.split('?')[0];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  });
}
