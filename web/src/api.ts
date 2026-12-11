import type {
  Card,
  Collection,
  Concept,
  Conflict,
  Decision,
  ExtDep,
  Graph,
  Lane,
  LogEntry,
  Me,
  Patch,
  PiScope,
  PiGoal,
  Pi,
  Proposal,
  Rec,
  Skill,
  Strategy,
  TrashItem,
} from '@vantage/shared';

/** Client data layer: one in-memory copy of the workspace, kept fresh by polling the server's change feed. */
export interface Data {
  cards: Map<string, Card>;
  lanes: Map<string, Lane>;
  concepts: Map<string, Concept>;
  decisions: Map<string, Decision>;
  strategy: Map<string, Strategy>;
  proposals: Map<string, Proposal>;
  graph: Map<string, Graph>;
  skills: Map<string, Skill>;
  piscopes: Map<string, PiScope>;
  pigoals: Map<string, PiGoal>;
  pis: Map<string, Pi>;
  extdeps: Map<string, ExtDep>;
  settings: Map<string, Rec & Record<string, unknown>>;
}
type Listener = () => void;
const NAME_KEY = 'vantage-name';
export type BatchOp =
  | {
      op?: 'update';
      col: Collection;
      id: string;
      set: Record<string, unknown>;
      reason?: string;
      action?: 'move' | 'update';
    }
  | { op: 'create'; col: Collection; data: Record<string, unknown>; reason?: string; id?: string }
  | { op: 'delete'; col: Collection; id: string; reason?: string };
export class ApiError extends Error {
  constructor(
    public status: number,
    msg: string,
    public conflicts?: Conflict[],
    public current?: Rec & Record<string, unknown>,
  ) {
    super(msg);
  }
}

export class Client {
  data: Data = {
    cards: new Map(),
    lanes: new Map(),
    concepts: new Map(),
    decisions: new Map(),
    strategy: new Map(),
    proposals: new Map(),
    graph: new Map(),
    skills: new Map(),
    piscopes: new Map(),
    pigoals: new Map(),
    pis: new Map(),
    extdeps: new Map(),
    settings: new Map(),
  };
  me: Me = { role: 'reader', name: '', writeAccess: 'all', version: '' };
  seq = 0;
  ready = false;
  offline = false;
  private ls = new Set<Listener>();
  private ver = 0;
  get accounts() {
    return this.me.auth === 'accounts';
  }
  get name() {
    if (this.accounts) return this.me.name;
    try {
      return localStorage.getItem(NAME_KEY) || '';
    } catch {
      return '';
    }
  }
  setName(n: string) {
    try {
      localStorage.setItem(NAME_KEY, n);
    } catch {
      /* private mode: name lasts for this tab */
    }
    this.me = { ...this.me, name: n };
    this.emit();
  }
  subscribe = (l: Listener) => {
    this.ls.add(l);
    return () => {
      this.ls.delete(l);
    };
  };
  snapshot = () => this.ver;
  private emit() {
    this.ver++;
    this.ls.forEach(l => l());
  }
  async req<T>(method: string, url: string, body?: unknown): Promise<T> {
    const r = await fetch(url, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        'x-vantage-name': encodeURIComponent(this.name),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: 'same-origin',
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(r.status, j.error || r.statusText, j.conflicts, j.current);
    return j as T;
  }
  async load() {
    const me = await this.req<Me>('GET', '/api/me');
    this.me = me.auth === 'accounts' ? me : { ...me, name: this.name };
    if (me.auth === 'accounts' && !me.signedIn) {
      this.ready = false;
      this.emit();
      return;
    }
    const all = await this.req<{ seq: number; cols: Record<string, Record<string, Rec>> }>('GET', '/api/data');
    this.seq = all.seq;
    (Object.keys(this.data) as (keyof Data)[]).forEach(k => {
      this.data[k] = new Map(Object.entries(all.cols[k] || {})) as never;
    });
    this.ready = true;
    this.emit();
  }
  private put(col: string, rec?: Rec, id?: string) {
    const m = this.data[col as keyof Data] as Map<string, Rec> | undefined;
    if (!m) return;
    if (rec) m.set(rec.id, rec);
    else if (id) m.delete(id);
  }
  async poll() {
    try {
      const r = await this.req<{ seq: number; changes: { col: string; id: string; rec?: Rec }[] }>(
        'GET',
        `/api/changes?since=${this.seq}`,
      );
      this.offline = false;
      if (r.changes.length) {
        r.changes.forEach(c => this.put(c.col, c.rec, c.id));
        this.seq = r.seq;
        this.emit();
      }
    } catch (e) {
      if (e instanceof ApiError && (e.status === 410 || (e.status === 401 && this.accounts))) await this.load();
      else if (!this.offline) {
        this.offline = true;
        this.emit();
      }
    }
  }
  /** live updates: server-sent events, with polling as the fallback (and a slow safety net while events flow) */
  startLive(ms = 4000) {
    if (typeof EventSource !== 'function') return this.startPolling(ms);
    let es: EventSource | null = null;
    let stopPoll: (() => void) | null = null;
    const open = () => {
      es = new EventSource(`/api/events?since=${this.seq}`);
      es.addEventListener('change', e => {
        const c = JSON.parse((e as MessageEvent).data) as { seq: number; col: string; id: string; rec?: Rec };
        if (c.seq <= this.seq) return;
        this.put(c.col, c.rec, c.id);
        this.seq = c.seq;
        this.offline = false;
        this.emit();
      });
      es.addEventListener('reload', () => void this.load());
      es.onopen = () => {
        stopPoll?.();
        stopPoll = this.startPolling(30000);
        if (this.offline) {
          this.offline = false;
          this.emit();
        }
      };
      es.onerror = () => {
        if (es?.readyState === EventSource.CLOSED) {
          stopPoll?.();
          stopPoll = this.startPolling(ms);
        }
      };
    };
    open();
    return () => {
      es?.close();
      stopPoll?.();
    };
  }
  startPolling(ms = 4000) {
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') this.poll();
    }, ms);
    return () => clearInterval(t);
  }
  async refreshMe() {
    const me = await this.req<Me>('GET', '/api/me');
    this.me = me.auth === 'accounts' ? me : { ...me, name: this.name };
    this.emit();
  }

  /** patch with three-way merge: base = the values this client saw for the fields it changes */
  async patch<T extends Rec>(
    col: Collection,
    id: string,
    set: Partial<T>,
    reason?: string,
    force?: string[],
  ): Promise<T> {
    const cur = (this.data[col as keyof Data] as Map<string, Rec>).get(id) as
      (Rec & Record<string, unknown>) | undefined;
    if (!cur) throw new ApiError(404, 'not found');
    const base: Record<string, unknown> = {};
    Object.keys(set).forEach(k => {
      base[k] = cur[k];
    });
    const rec = await this.req<T>('PATCH', `/api/${col}/${id}`, {
      baseRev: cur.rev,
      base,
      set,
      reason,
      force,
    } satisfies Patch);
    this.put(col, rec);
    this.emit();
    return rec;
  }
  async create<T extends Rec>(col: Collection, data: Partial<T>, reason?: string, id?: string): Promise<T> {
    const rec = await this.req<T>('POST', `/api/${col}`, { data, reason, id });
    this.put(col, rec);
    this.emit();
    return rec;
  }
  async remove(col: Collection, id: string, reason?: string) {
    await this.req('DELETE', `/api/${col}/${id}${reason ? `?reason=${encodeURIComponent(reason)}` : ''}`);
    this.put(col, undefined, id);
    this.emit();
  }
  /** several writes as one transaction on the server: all succeed, or none does.
   *  An op is an update ({ col, id, set }), a creation ({ op: 'create', col, data }) or a deletion ({ op: 'delete', col, id }). */
  async batch(ops: BatchOp[]) {
    const body = {
      ops: ops.map(o => {
        if (o.op === 'create') return { op: 'create', col: o.col, data: o.data, reason: o.reason, id: o.id };
        if (o.op === 'delete') return { op: 'delete', col: o.col, id: o.id, reason: o.reason };
        const cur = (this.data[o.col as keyof Data] as Map<string, Rec>).get(o.id) as Rec & Record<string, unknown>;
        const base: Record<string, unknown> = {};
        Object.keys(o.set).forEach(k => {
          base[k] = cur[k];
        });
        return {
          col: o.col,
          id: o.id,
          action: o.action,
          patch: { baseRev: cur.rev, base, set: o.set, reason: o.reason },
        };
      }),
    };
    const recs = await this.req<(Rec | null)[]>('POST', '/api/batch', body);
    recs.forEach((r, i) => this.put(ops[i].col, r || undefined, ops[i].id));
    this.emit();
    return recs;
  }
  log(q: { col?: string; recId?: string } = {}) {
    const p = new URLSearchParams(q as Record<string, string>);
    return this.req<LogEntry[]>('GET', `/api/log?${p}`);
  }
  trash() {
    return this.req<TrashItem[]>('GET', '/api/trash');
  }
  async restore(id: string) {
    const r = await this.req<Rec & { id: string }>('POST', `/api/trash/${id}/restore`);
    await this.poll();
    return r;
  }
  async login(password: string, email?: string) {
    await this.req('POST', '/api/login', { password, email });
    if (this.accounts) await this.load();
    else await this.refreshMe();
  }
  async logout() {
    await this.req('POST', '/api/logout');
    if (this.accounts) {
      location.hash = '';
      await this.load();
    } else await this.refreshMe();
  }
  get canWrite() {
    return this.me.role !== 'reader' && (!this.accounts || !!this.me.signedIn);
  }
}
export const api = new Client();
