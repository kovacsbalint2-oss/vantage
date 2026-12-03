import { useEffect, useState } from 'react';
import { qLabel, type LogEntry, type TrashItem } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { openModal, toast, write } from '../ui';
import { openCard } from './CardDrawer';

export function StrategyView() {
  const a = useApi(); const s = a.data.strategy.get('main'); const caps = [...a.data.cards.values()].filter(c => c.kind !== 'moment');
  if (!s) return <section className="view"><h1>Strategy</h1><p className="hint">No strategy recorded yet.</p></section>;
  const on = caps.length ? Math.round(100 * caps.filter(c => s.goals.some(g => g.id === c.goal)).length / caps.length) : 0;
  return <section className="view strat"><h1 className="vision">{s.vision}</h1>
    <p className="kpis"><b>{on}%</b> of roadmap items serve a strategic goal</p>
    <div className="goals">{s.goals.map(g => { const cs = caps.filter(c => c.goal === g.id); return <article key={g.id} className="goal"><h2><span className="gid">{g.id}</span> {g.title}</h2><p>{g.outcome}</p><p className="hint">Measure: {g.measure}{g.target ? ` · target ${g.target}` : ''}{g.by ? ` by ${g.by}` : ''}</p>
      <ul>{cs.map(c => <li key={c.id}><button type="button" className="linkish" onClick={() => openCard(c.id)}>{c.title}</button> <span className="hint">{qLabel(c.q)} · {c.status}</span></li>)}</ul></article>; })}</div>
    <div className="row"><div><h3>Principles</h3><ul>{s.principles.map(p => <li key={p}>{p}</li>)}</ul></div><div><h3>Not our goals</h3><ul>{s.nonGoals.map(p => <li key={p}>{p}</li>)}</ul></div></div>
    <h3>Off strategy</h3><ul>{caps.filter(c => !s.goals.some(g => g.id === c.goal)).map(c => <li key={c.id}><button type="button" className="linkish" onClick={() => openCard(c.id)}>{c.title}</button></li>)}</ul>
  </section>;
}
export function ConceptsView() {
  const a = useApi(); const list = [...a.data.concepts.values()].sort((x, y) => x.priority - y.priority);
  return <section className="view"><h1>Concepts</h1><p className="hint">Service concepts in priority order.</p>
    <div className="clist">{list.map(k => { const cs = [...a.data.cards.values()].filter(c => c.concepts.includes(k.id)); return <article key={k.id} className="ccard"><span className={`cst s-${k.status}`}>{k.status}</span><h2>{k.title}</h2><p>{k.summary.pill}</p><p className="hint">{cs.length} roadmap item(s){cs.length ? ` · ${qLabel(cs.map(c => c.q).sort()[0])} – ${qLabel(cs.map(c => c.q).sort().slice(-1)[0])}` : ''}</p></article>; })}</div></section>;
}
export function DecisionsView() {
  const a = useApi(); const list = [...a.data.decisions.values()];
  return <section className="view"><h1>Decisions</h1><table className="tbl"><thead><tr><th>Decision</th><th>Decision maker</th><th>Wanted</th><th>Status</th><th>Affects</th></tr></thead><tbody>
    {list.map(d => <tr key={d.id}><td><b>{d.title}</b><div className="hint">{d.subject}</div></td><td>{d.maker}</td><td>{qLabel(d.want)}</td><td>{d.status}</td><td>{d.cards.map(id => a.data.cards.get(id)).filter(Boolean).map(c => <button key={c!.id} type="button" className="linkish" onClick={() => openCard(c!.id)}>{c!.title}</button>)}</td></tr>)}</tbody></table></section>;
}
export function DepsView() {
  const a = useApi(); const cards = [...a.data.cards.values()].filter(c => c.prereqs.length);
  return <section className="view"><h1>Dependencies</h1><p className="hint">Item-level prerequisites. The concept-level map comes in the next phase.</p>
    <table className="tbl"><thead><tr><th>Item</th><th>Quarter</th><th>Depends on</th></tr></thead><tbody>{cards.map(c => <tr key={c.id}><td><button type="button" className="linkish" onClick={() => openCard(c.id)}>{c.title}</button></td><td>{qLabel(c.q)}</td>
      <td>{c.prereqs.map(p => a.data.cards.get(p)).filter(Boolean).map(p => <div key={p!.id}><button type="button" className="linkish" onClick={() => openCard(p!.id)}>{p!.title}</button> <span className={p!.q >= c.q && p!.status !== 'done' ? 'warn' : 'hint'}>{qLabel(p!.q)}</span></div>)}</td></tr>)}</tbody></table></section>;
}
const FIL: [string, string][] = [['', 'All'], ['cards', 'Roadmap'], ['concepts', 'Concepts'], ['decisions', 'Decisions'], ['strategy', 'Strategy'], ['system', 'System']];
export function LogView() {
  useApi(); const [col, setCol] = useState(''); const [l, setL] = useState<LogEntry[] | null>(null); const [q, setQ] = useState('');
  useEffect(() => { api.log(col ? { col } : {}).then(setL).catch(e => toast(e.message)); }, [col, api.seq]);
  const show = (v: unknown) => v == null || v === '' ? '—' : typeof v === 'string' ? v : Array.isArray(v) && v.every(x => typeof x === 'string') ? v.join(', ') : JSON.stringify(v);
  const rows = (l || []).filter(e => !q || `${e.title} ${e.by} ${e.reason || ''}`.toLowerCase().includes(q.toLowerCase()));
  return <section className="view"><h1>Log</h1><div className="tools">{FIL.map(([v, t]) => <button type="button" key={v} className={`chipbtn${col === v ? ' on' : ''}`} onClick={() => setCol(v)}>{t}</button>)}<input type="search" className="search" placeholder="Search the log" value={q} onChange={e => setQ(e.target.value)} aria-label="Search the log" /></div>
    {!l ? <p className="hint">Loading…</p> : <ol className="log">{rows.map(e => <li key={e.id}><div className="lm"><span>{new Date(e.at).toLocaleString('en-GB')}</span><b>{e.by}</b><span className="tag">{e.action}</span></div>
      <div>{e.col === 'cards' && api.data.cards.has(e.recId) ? <button type="button" className="linkish" onClick={() => openCard(e.recId)}>{e.title}</button> : <b>{e.title}</b>}{e.reason && <span> — {e.reason}</span>}
        {e.changes && <ul className="chg">{e.changes.map(c => <li key={c.field}><code>{c.field}</code>: {show(c.from).slice(0, 120)} → {show(c.to).slice(0, 120)}</li>)}</ul>}</div></li>)}{!rows.length && <li className="hint">No entries.</li>}</ol>}</section>;
}
export function TrashView() {
  const a = useApi(); const [t, setT] = useState<TrashItem[] | null>(null);
  const load = () => api.trash().then(setT).catch(e => toast(e.message)); useEffect(() => { load(); }, [api.seq]);
  return <section className="view"><h1>Trash</h1><p className="hint">Deleted items stay here until an admin removes them for good.</p>
    <ul className="trash">{(t || []).map(x => <li key={x.id}><b>{String(x.rec.title ?? x.rec.name ?? x.rec.id)}</b> <span className="hint">{x.col} · deleted {new Date(x.at).toLocaleString('en-GB')} by {x.by}</span>
      {a.canWrite && <button type="button" className="btn sm" onClick={async () => { const r = await write(() => api.restore(x.id), 'restoring'); if (r) { toast('Restored.'); load(); } }}>Restore</button>}
      {a.me.role === 'admin' && <button type="button" className="btn sm danger" onClick={async () => { if (!confirm('Delete for good? This cannot be undone.')) return; await write(() => api.req('DELETE', `/api/trash/${x.id}`), 'deleting'); load(); }}>Delete for good</button>}</li>)}{t && !t.length && <li className="hint">The trash is empty.</li>}</ul></section>;
}
export function AdminView() {
  const a = useApi(); const [s, setS] = useState<string[] | null>(null);
  const load = () => api.req<string[]>('GET', '/api/admin/snapshots').then(setS).catch(e => toast(e.message));
  useEffect(() => { if (a.me.role === 'admin') load(); }, [a.me.role]);
  if (a.me.role !== 'admin') return <section className="view"><h1>Admin</h1><p>Log in as admin from the menu.</p></section>;
  return <section className="view"><h1>Admin</h1>
    <h2>Snapshots</h2><p className="hint">A snapshot is taken every day, and before every restore.</p>
    <p><button type="button" className="btn sm" onClick={async () => { await write(() => api.req('POST', '/api/admin/snapshots')); load(); toast('Snapshot taken.'); }}>Take a snapshot now</button> <a className="btn sm ghost" href="/api/admin/export">Export all data (JSON)</a></p>
    <ul className="trash">{(s || []).map(n => <li key={n}><code>{n}</code><button type="button" className="btn sm" onClick={async () => { const ok = await openModal<boolean>(close => <div><h3>Restore {n}?</h3><p>The current state is saved as a snapshot first. Everyone sees the restored data on their next refresh.</p><div className="acts"><button className="btn ghost" onClick={() => close(false)}>Cancel</button><button className="btn pri" onClick={() => close(true)}>Restore</button></div></div>); if (!ok) return; await write(() => api.req('POST', `/api/admin/snapshots/${encodeURIComponent(n)}/restore`)); await api.load(); toast('Restored.'); }}>Restore</button></li>)}</ul></section>;
}
