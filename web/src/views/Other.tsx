import { AdminTools } from './Phase3';
import { DataTools, adminDsLink } from './Phase4';
import { UsersAdmin } from './Accounts';
import { useEffect, useState } from 'react';
import type { LogEntry, TrashItem } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { openModal, toast, write } from '../ui';
import { openCard } from './CardDrawer';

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
    <ul className="trash">{(s || []).map(n => <li key={n}><code>{n}</code><button type="button" className="btn sm" onClick={async () => { const ok = await openModal<boolean>(close => <div><h3>Restore {n}?</h3><p>The current state is saved as a snapshot first. Everyone sees the restored data on their next refresh.</p><div className="acts"><button className="btn ghost" onClick={() => close(false)}>Cancel</button><button className="btn pri" onClick={() => close(true)}>Restore</button></div></div>); if (!ok) return; await write(() => api.req('POST', `/api/admin/snapshots/${encodeURIComponent(n)}/restore`)); await api.load(); toast('Restored.'); }}>Restore</button></li>)}</ul><UsersAdmin /><DataTools /><h2>Mockups</h2>{adminDsLink()}<AdminTools /></section>;
}
