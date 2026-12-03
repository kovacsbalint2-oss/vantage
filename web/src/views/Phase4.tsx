import { useState, type ReactNode } from 'react';
import { EXT_TYPES, OP_BOXES, agentSpec, cleanScreens, extConflict, extItems, isQ, mockupRules, onePagerRules, qAdd, qLabel, qNow, type Card, type Concept, type DesignSystem, type Exposure, type ExtDep, type Goal, type MockScreen, type Mockup, type OnePager, type OnePagerTemplate } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { aiFeedback, aiReady, runAi } from '../aiui';
import { openModal, toast, write } from '../ui';
import { rid } from '../components/kit';
import { openCard } from './CardDrawer';
import { blankConcept, conceptLink } from './Concepts';

const EXPO: Record<string, string> = { high: 'High', mid: 'Medium', low: 'Low', '': 'Not classified' };
const Badge = ({ e }: { e: Exposure }) => <span className={`xb x-${e || 'none'}`}>{EXPO[e]}</span>;
const now = () => new Date().toISOString();
const allCards = () => [...api.data.cards.values()];

/* ---------- external dependencies ---------- */
export function ExtList() {
  const a = useApi(); const [f, setF] = useState<{ exp: string; conf: boolean }>({ exp: 'all', conf: false }); const cs = allCards();
  const all = [...a.data.extdeps.values()]; const ord: Record<string, number> = { high: 0, mid: 1, low: 2, '': 3 };
  const rows = all.filter(x => (f.exp === 'all' || x.exposure === (f.exp === 'none' ? '' : f.exp)) && (!f.conf || extConflict(x, cs))).sort((x, y) => ord[x.exposure] - ord[y.exposure] || x.org.localeCompare(y.org));
  const chip = (v: string, l: string, n: number) => <button type="button" className={`chipbtn${f.exp === v ? ' on' : ''}`} aria-pressed={f.exp === v} onClick={() => setF({ ...f, exp: v })}>{l} <b>{n}</b></button>;
  return <>
    <div className="xbar">{chip('all', 'All', all.length)}{chip('high', 'High', all.filter(x => x.exposure === 'high').length)}{chip('mid', 'Medium', all.filter(x => x.exposure === 'mid').length)}{chip('low', 'Low', all.filter(x => x.exposure === 'low').length)}{chip('none', 'Not classified', all.filter(x => !x.exposure).length)}
      <button type="button" className={`chipbtn${f.conf ? ' on' : ''}`} aria-pressed={f.conf} onClick={() => setF({ ...f, conf: !f.conf })}>⚠ Timing conflict <b>{all.filter(x => extConflict(x, cs)).length}</b></button><span className="sp" />
      <button type="button" className="btn sm" onClick={() => extCsv(all)}>Export CSV</button>{a.canWrite && <button type="button" className="btn sm pri" onClick={() => openExt()}>+ External dependency</button>}</div>
    <p className="hint">Exposure is set by a person, with a reason: criticality, timing, replaceability and consequence — not the number of links. A timing conflict means the dependency is expected after the earliest affected item starts.</p>
    {rows.length ? <div className="tw"><table className="xtab"><thead><tr><th>Organisation</th><th>Dependency</th><th>Type</th><th>Expected</th><th>Exposure</th><th>Affected</th><th>Timing</th></tr></thead><tbody>{rows.map(x => { const k = extConflict(x, cs); return <tr key={x.id} tabIndex={0} onClick={() => openExt(x.id)} onKeyDown={e => e.key === 'Enter' && openExt(x.id)}>
      <td>{x.org || <span className="missing">missing</span>}</td><td><b>{x.name}</b>{x.desc && <div className="hint">{x.desc.slice(0, 120)}</div>}</td><td>{x.type}</td><td>{x.due ? (isQ(x.due) ? qLabel(x.due) : x.due) : <span className="missing">missing</span>}</td>
      <td><Badge e={x.exposure} />{x.exposure && x.exposureWhy && <div className="hint">{x.exposureWhy}</div>}{!x.exposure && x.aiExposure?.level && <div className="hint">✦ proposal: {EXPO[x.aiExposure.level]}</div>}</td><td>{extItems(x, cs).length || '—'}</td><td>{k ? <span className="xconf">⚠ expected {k.due}, “{k.card.title}” starts {k.start}</span> : '—'}</td></tr>; })}</tbody></table></div> : <p className="empty">No external dependency{f.exp !== 'all' || f.conf ? ' matches the filter' : ' recorded yet'}.</p>}
  </>;
}
function extCsv(xs: ExtDep[]) {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`; const cs = allCards();
  const head = ['Organisation', 'Dependency', 'Type', 'Expected', 'Status', 'Exposure', 'Exposure reason', 'Affected items', 'Timing conflict', 'Concepts', 'Goals', 'Contact', 'Evidence'];
  const lines = xs.map(x => { const k = extConflict(x, cs); return [x.org, x.name, x.type, x.due, x.status, EXPO[x.exposure], x.exposureWhy, extItems(x, cs).map(c => c.title).join('; '), k ? `expected ${k.due}, ${k.card.title} starts ${k.start}` : '', x.concepts.map(id => api.data.concepts.get(id)?.title || id).join('; '), x.goals.join('; '), x.contact, x.evidence].map(q).join(','); });
  const u = URL.createObjectURL(new Blob(['﻿' + [head.map(q).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' })); const l = document.createElement('a'); l.href = u; l.download = 'external-dependencies.csv'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
}
const blankExt = (): Partial<ExtDep> => ({ name: '', org: '', type: 'Development', desc: '', due: '', status: 'Expected', exposure: '', exposureWhy: '', cards: [], concepts: [], goals: [], decisions: [], contact: '', evidence: '' });
export async function openExt(id?: string, pre: Partial<ExtDep> = {}) {
  const cur = id ? api.data.extdeps.get(id) : undefined; await openModal(close => <ExtForm x={cur} pre={pre} close={() => close()} />, true);
}
function Pick({ label, opts, val, set, ro }: { label: string; opts: [string, string][]; val: string[]; set: (v: string[]) => void; ro: boolean }) {
  return <fieldset className="pick"><legend>{label}</legend><div>{opts.map(([id, t]) => <label key={id} className="chk"><input type="checkbox" disabled={ro} checked={val.includes(id)} onChange={e => set(e.target.checked ? [...val, id] : val.filter(v => v !== id))} /> {t}</label>)}{!opts.length && <span className="hint">None.</span>}</div></fieldset>;
}
function ExtForm({ x, pre, close }: { x?: ExtDep; pre: Partial<ExtDep>; close: () => void }) {
  const a = useApi(); const live = x ? a.data.extdeps.get(x.id) || x : undefined; const [v, setV] = useState<Partial<ExtDep>>(() => ({ ...blankExt(), ...(x || {}), ...pre })); const ro = !a.canWrite; const set = (p: Partial<ExtDep>) => setV({ ...v, ...p });
  const expChanged = (v.exposure || '') !== (x?.exposure || '') || (v.exposureWhy || '') !== (x?.exposureWhy || '');
  const k = live ? extConflict({ ...live, ...v } as ExtDep, allCards()) : null;
  const save = async () => { if (!v.name?.trim()) { toast('Give the dependency a name.'); return; } if (v.exposure && !v.exposureWhy?.trim()) { toast('Exposure needs a reason.'); return; }
    const { id: _i, rev: _r, createdAt: _c, createdBy: _b, updatedAt: _u, updatedBy: _w, ...data } = v as ExtDep; const why = expChanged && v.exposure ? `Exposure ${EXPO[v.exposure]}: ${v.exposureWhy}` : undefined;
    const ok = await write(f => x ? api.patch<ExtDep>('extdeps', x.id, data, why || 'External dependency edited', f) : api.create<ExtDep>('extdeps', data, why || 'External dependency added')); if (ok) { toast('Saved.'); close(); } };
  const del = async () => { if (!x) return; if (await write(() => api.remove('extdeps', x.id, 'External dependency removed'))) { toast('Moved to the trash.'); close(); } };
  const propose = async () => { if (!x) return; const r = await runAi<{ level: Exposure; why: string }>('exposure', { extId: x.id }); if (r) toast(`✦ Proposal: ${EXPO[r.level]}. Use it or set your own.`); };
  const goals = a.data.strategy.get('main')?.goals || [];
  return <div className="extf"><h3>{x ? x.name : 'New external dependency'}</h3>
    {k && <p className="warnline">⚠ Timing conflict: expected {k.due}, “{k.card.title}” starts {k.start}.</p>}
    <div className="grid2"><label className="field">Dependency<input value={v.name} readOnly={ro} onChange={e => set({ name: e.target.value })} /></label><label className="field">Organisation<input value={v.org} readOnly={ro} onChange={e => set({ org: e.target.value })} /></label>
      <label className="field">Type<select value={v.type} disabled={ro} onChange={e => set({ type: e.target.value })}>{EXT_TYPES.map(t => <option key={t}>{t}</option>)}</select></label><label className="field">Expected delivery <span className="hint">quarter like {qNow()}, or YYYY-MM</span><input value={v.due} readOnly={ro} onChange={e => set({ due: e.target.value })} /></label>
      <label className="field">Status<input value={v.status} readOnly={ro} onChange={e => set({ status: e.target.value })} /></label><label className="field">Contact<input value={v.contact} readOnly={ro} onChange={e => set({ contact: e.target.value })} /></label></div>
    <label className="field">What we need from them<textarea rows={2} value={v.desc} readOnly={ro} onChange={e => set({ desc: e.target.value })} /></label>
    <label className="field">Source / evidence<textarea rows={2} value={v.evidence} readOnly={ro} onChange={e => set({ evidence: e.target.value })} /></label>
    <fieldset className="expo"><legend>Exposure</legend><div className="vrow">{(['high', 'mid', 'low', ''] as Exposure[]).map(e => <label key={e || 'none'} className="chk"><input type="radio" name="expo" disabled={ro} checked={(v.exposure || '') === e} onChange={() => set({ exposure: e })} /> {EXPO[e]}</label>)}</div>
      <label className="field">Reason <span className="hint">required when exposure is set</span><textarea rows={2} value={v.exposureWhy} readOnly={ro} onChange={e => set({ exposureWhy: e.target.value })} /></label>
      {live?.aiExposure?.level && <p className="hint">✦ AI proposal: <b>{EXPO[live.aiExposure.level]}</b> — {live.aiExposure.why} {!ro && <button type="button" className="linkish" onClick={() => set({ exposure: live.aiExposure!.level, exposureWhy: live.aiExposure!.why })}>Use the proposal</button>}</p>}
      {x && aiReady() && <button type="button" className="btn sm ai" onClick={propose}>✦ Propose exposure</button>}</fieldset>
    <Pick label="Roadmap items" ro={ro} opts={allCards().filter(c => c.kind !== 'moment').map(c => [c.id, `${c.title} (${qLabel(c.q)})`])} val={v.cards || []} set={cards => set({ cards })} />
    <Pick label="Concepts" ro={ro} opts={[...a.data.concepts.values()].map(c => [c.id, c.title])} val={v.concepts || []} set={concepts => set({ concepts })} />
    <div className="grid2"><Pick label="Goals" ro={ro} opts={goals.map((g: Goal) => [g.id, `${g.id} ${g.title}`])} val={v.goals || []} set={goals => set({ goals })} /><Pick label="Decisions" ro={ro} opts={[...a.data.decisions.values()].map(d => [d.id, d.title])} val={v.decisions || []} set={decisions => set({ decisions })} /></div>
    <div className="acts">{x && !ro && <button type="button" className="btn ghost" onClick={del}>Delete</button>}<span className="sp" /><button type="button" className="btn ghost" onClick={close}>{ro ? 'Close' : 'Cancel'}</button>{!ro && <button type="button" className="btn pri" onClick={save}>Save</button>}</div></div>;
}
/** card drawer: the item's external dependencies */
export function ExtForCard({ c }: { c: Card }) {
  const a = useApi(); const cs = allCards(); const xs = [...a.data.extdeps.values()].filter(x => extItems(x, cs).some(y => y.id === c.id));
  return <section className="dsec"><h3>External dependencies</h3><ul className="deps">{xs.map(x => { const k = extConflict(x, cs); return <li key={x.id}><button type="button" className="linkish" onClick={() => openExt(x.id)}>{x.name}</button> <span className="hint">{x.org}{x.due ? ` · ${isQ(x.due) ? qLabel(x.due) : x.due}` : ''}</span> <Badge e={x.exposure} />{k && <span className="xconf"> ⚠ late</span>}</li>; })}{!xs.length && <li className="hint">None.</li>}</ul>
    {a.canWrite && <button type="button" className="btn sm ghost" onClick={() => openExt(undefined, { cards: [c.id] })}>+ External dependency</button>}</section>;
}
/** roadmap tile badge: a high-exposure dependency, or one that arrives too late, touches this item */
export function ExtBadge({ c }: { c: Card }) {
  const a = useApi(); if (c.kind === 'moment' || !a.data.extdeps.size) return null; const cs = allCards();
  const xs = [...a.data.extdeps.values()].filter(x => extItems(x, cs).some(y => y.id === c.id)); const hi = xs.filter(x => x.exposure === 'high' || extConflict(x, cs)?.card.id === c.id);
  return hi.length ? <span className="xflag" title={hi.map(x => `${x.org}: ${x.name}`).join('\n')}>⚑ external</span> : null;
}

/* ---------- design system for mockups ---------- */
const getDs = () => api.data.settings.get('design') as unknown as DesignSystem | undefined;
const COLS: [keyof DesignSystem['colors'], string][] = [['primary', 'Primary'], ['background', 'Background'], ['text', 'Text'], ['muted', 'Muted text'], ['line', 'Lines'], ['surface', 'Cards']];
export function parseDs(name: string, txt: string): Partial<DesignSystem> {
  if (/\.json$/i.test(name)) { const j = JSON.parse(txt); return { name: j.name || '', brand: j.brand || '', text: j.text || j.guidelines || '', colors: j.colors || {}, font: j.font || '', radius: String(j.radius ?? ''), nav: j.nav || [], menu: j.menu || [] }; }
  if (/\.css$/i.test(name)) { const v = (n: string) => (new RegExp(`--(?:color-)?(?:${n})\\s*:\\s*([^;]+);`, 'i').exec(txt) || [])[1]?.trim() || ''; const rad = (/--(?:radius|border-radius|radius-md)\s*:\s*([0-9.]+)px/i.exec(txt) || [])[1];
    return { text: `Visual tokens from ${name}.`, colors: { primary: v('primary|brand|accent'), background: v('background|bg'), text: v('text|fg|foreground|ink'), muted: v('muted|text-muted'), line: v('border|line'), surface: v('surface|card') }, font: ((/--(?:font|font-family|font-sans)\s*:\s*([^;]+);/i.exec(txt) || [])[1] || '').trim(), radius: rad ? String(Math.round(+rad)) : '' }; }
  return { text: txt };
}
export async function dsPanel() { await openModal(close => <DsForm close={() => close()} />, true); }
function DsForm({ close }: { close: () => void }) {
  const cur = getDs(); const [v, setV] = useState<Partial<DesignSystem>>(() => ({ name: '', brand: '', text: '', colors: {}, font: '', radius: '', nav: [], menu: [], ...(cur || {}) })); const set = (p: Partial<DesignSystem>) => setV({ ...v, ...p });
  const read = async (f?: File) => { if (!f) return; try { const o = parseDs(f.name, await f.text()); setV({ ...v, ...Object.fromEntries(Object.entries(o).filter(([, x]) => x && (typeof x !== 'object' || Object.values(x).some(Boolean)))), name: o.name || v.name || f.name.replace(/\.[^.]+$/, '') }); toast(`Read: ${f.name}`); } catch (e) { toast(`The file could not be read: ${(e as Error).message}`); } };
  const save = async (doc: Partial<DesignSystem>, msg: string) => { const ok = await write(async f => cur ? api.patch<DesignSystem>('settings', 'design', doc, msg, f) : (await api.req('POST', '/api/settings', { id: 'design', data: doc, reason: msg }), await api.poll(), true)); if (ok) { toast(msg); close(); } };
  const list = (s: string) => s.split(',').map(x => x.trim()).filter(Boolean);
  return <div><h3>Design system for mockups</h3><p className="hint">The guidelines go to the AI with every mockup; the colours, font and corner radius drive the drawing in colour mode. Black-and-white mode stays neutral.</p>
    <label className="dsdrop">Choose a file: .json tokens, .md or .txt guidelines, .css variables<input type="file" accept=".json,.md,.txt,.css" onChange={e => read(e.target.files?.[0])} /></label>
    <div className="grid2"><label className="field">Name<input value={v.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Acme DS 3" /></label><label className="field">Brand<input value={v.brand} onChange={e => set({ brand: e.target.value })} /></label></div>
    <label className="field">Guidelines for the AI<textarea rows={6} value={v.text} onChange={e => set({ text: e.target.value })} placeholder="Components, layout rules, tone of microcopy, do and don’t" /></label>
    <div className="dsgrid">{COLS.map(([k, l]) => <label key={k} className="field">{l}<span className="dsc"><input type="color" value={/^#[0-9a-f]{6}$/i.test(v.colors?.[k] || '') ? v.colors![k] : '#000000'} onChange={e => set({ colors: { ...v.colors, [k]: e.target.value } })} aria-label={`${l} colour`} /><input value={v.colors?.[k] || ''} placeholder="not set" onChange={e => set({ colors: { ...v.colors, [k]: e.target.value } })} aria-label={`${l} hex`} /></span></label>)}</div>
    <div className="grid2"><label className="field">Font family<input value={v.font} onChange={e => set({ font: e.target.value })} placeholder="e.g. Inter, sans-serif" /></label><label className="field">Corner radius (px)<input value={v.radius} onChange={e => set({ radius: e.target.value.replace(/[^0-9]/g, '') })} /></label>
      <label className="field">Mobile bottom navigation<input defaultValue={(v.nav || []).join(', ')} onBlur={e => set({ nav: list(e.target.value) })} placeholder="Home, Activity, Profile" /></label><label className="field">Web menu<input defaultValue={(v.menu || []).join(', ')} onBlur={e => set({ menu: list(e.target.value) })} placeholder="Home, Requests, Help" /></label></div>
    <div className="acts">{cur?.name && <button type="button" className="btn ghost" onClick={() => save({ name: '', brand: '', text: '', colors: {}, font: '', radius: '', nav: [], menu: [] }, 'Design system removed')}>Remove</button>}<span className="sp" /><button type="button" className="btn ghost" onClick={close}>Cancel</button><button type="button" className="btn pri" disabled={!v.name?.trim() && !v.text?.trim()} onClick={() => save(v, `Design system “${v.name || 'attached'}” saved`)}>Save design system</button></div></div>;
}

/* ---------- mockups ---------- */
export function MockView({ m }: { m: Pick<Mockup, 'screens' | 'platform' | 'color'> }) {
  const ds = getDs(); const c = m.color && ds ? ds.colors : {};
  const style = { '--mk-pri': c.primary || '#111', '--mk-bg': c.background || '#fff', '--mk-fg': c.text || '#111', '--mk-mut': c.muted || '#666', '--mk-line': c.line || '#bbb', '--mk-surf': c.surface || '#f3f3f3', '--mk-rad': `${m.color && ds?.radius ? ds.radius : 4}px`, fontFamily: m.color && ds?.font ? ds.font : undefined } as React.CSSProperties;
  const nav = m.platform === 'mobile' ? ds?.nav || [] : ds?.menu || [];
  return <div className={`mk mk-${m.platform}`} style={style}>{m.screens.map((s, i) => <figure key={i} className="mkscr" aria-label={`Screen ${i + 1}: ${s.title}`}><span className="mkstamp">MOCKUP</span>
    {m.platform === 'web' && <div className="mkmenu">{(nav.length ? nav : ['Home', 'Help']).map(n => <span key={n}>{n}</span>)}</div>}
    <div className="mkbody">{s.blocks.map((b, j) => <Blk key={j} b={b} />)}</div>
    {m.platform === 'mobile' && nav.length > 0 && <div className="mknav">{nav.slice(0, 5).map(n => <span key={n}>{n}</span>)}</div>}<figcaption>{i + 1}. {s.title}</figcaption></figure>)}</div>;
}
function Blk({ b }: { b: MockScreen['blocks'][number] }) {
  switch (b.t) {
    case 'title': return <h5>{b.text}</h5>; case 'button': return <span className="mkbtn">{b.text || 'Continue'}</span>; case 'input': return <span className="mkin">{b.text || 'Field'}</span>;
    case 'list': return <ul className="mklist">{(b.items || []).map((x, i) => <li key={i}>{x}</li>)}</ul>; case 'card': return <div className="mkcard"><b>{b.text}</b>{(b.items || []).map((x, i) => <div key={i}>{x}</div>)}</div>;
    case 'tabs': return <div className="mktabs">{(b.items || []).map((x, i) => <span key={i} className={i ? '' : 'on'}>{x}</span>)}</div>; case 'notice': return <p className="mknote">{b.text}</p>; case 'image': return <div className="mkimg" aria-hidden="true" />;
    default: return <p>{b.text}</p>;
  }
}
type MkReq = { platform: 'mobile' | 'web'; color: boolean; note: string };
async function askMk(title: string, prev?: Mockup): Promise<MkReq | undefined> {
  const ds = getDs();
  return openModal<MkReq>(close => <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); close({ platform: f.get('p') === 'web' ? 'web' : 'mobile', color: f.get('c') === 'on', note: String(f.get('n') || '').trim() }); }}>
    <h3>{prev ? 'New version of the mockup' : `Mockup for “${title}”`}</h3>
    <div className="grid2"><label className="field">Platform<select name="p" defaultValue={prev?.platform || 'mobile'}><option value="mobile">Mobile app</option><option value="web">Web</option></select></label><label className="chk"><input type="checkbox" name="c" defaultChecked={prev?.color ?? false} /> Colour mode (design system tokens)</label></div>
    <label className="field">{prev ? 'What should change?' : 'Note'} <span className="hint">{prev ? 'required' : 'optional'}</span><textarea name="n" rows={3} required={!!prev} /></label>
    <p className="hint">Design system: <b>{ds?.name || 'generic patterns'}</b> <button type="button" className="linkish" onClick={() => dsPanel()}>{ds?.name ? 'Change' : 'Attach yours'}</button>{!aiReady() && ' · Without the AI connection a neutral three-screen flow is drawn.'}</p>
    <div className="acts"><button type="button" className="btn ghost" onClick={() => close()}>Cancel</button><button className={`btn ${aiReady() ? 'ai' : 'pri'}`}>{aiReady() ? '✦ Generate' : 'Draw'}</button></div></form>);
}
export async function makeMockup(k: Concept, elId: string, prev?: Mockup) {
  const e = k.elements.find(x => x.id === elId); if (!e) return; const r = await askMk(e.name, prev); if (!r) return;
  let screens: MockScreen[] = []; let engine: 'rules' | 'ai' = 'rules';
  if (aiReady()) { const out = await runAi<{ screens: MockScreen[] }>('mockup', { conceptId: k.id, elementId: elId, platform: r.platform, instruction: [prev ? `Previous version: ${JSON.stringify(prev.screens).slice(0, 3000)}` : '', r.note].filter(Boolean).join('\n') }); if (!out) return; screens = cleanScreens(out.screens); engine = 'ai'; }
  else screens = mockupRules(e.name, e.desc);
  if (!screens.length) { toast('The AI gave no usable screens.'); return; }
  const m: Mockup = { id: rid('mk'), target: { type: 'element', id: elId }, platform: r.platform, screens, note: r.note, engine, ai: engine === 'ai', at: now(), by: api.name, color: r.color };
  const keep = await openModal<boolean>(close => <div><h3>{e.name} — {engine === 'ai' ? '✦ AI mockup' : 'rule-based mockup'}</h3><MockView m={m} /><div className="acts"><button type="button" className="btn ghost" onClick={() => close(false)}>Discard</button><button type="button" className="btn pri" onClick={() => close(true)}>Keep on the concept</button></div></div>, true);
  if (!keep) { if (engine === 'ai') aiFeedback('mockup', e.name); return; }
  const cur = api.data.concepts.get(k.id)!; if (await write(f => api.patch<Concept>('concepts', k.id, { mockups: [...(cur.mockups || []), m] }, `Mockup added for “${e.name}”${r.note ? `: ${r.note}` : ''}`, f))) toast(engine === 'ai' ? 'Kept. It stays marked AI-generated until reviewed.' : 'Kept.');
}
async function openMock(k: Concept, m: Mockup) {
  const e = k.elements.find(x => x.id === m.target.id); const ro = !api.canWrite;
  const act = await openModal<'ok' | 'new' | 'del'>(close => <div><h3>{e?.name || 'Mockup'} {m.ai && <span className="prov">AI-generated</span>}</h3><p className="hint">{new Date(m.at).toLocaleDateString('en-GB')} · {m.by} · {m.platform}{m.note ? ` · “${m.note}”` : ''}</p><MockView m={m} />
    <div className="acts">{!ro && <button type="button" className="btn ghost" onClick={() => close('del')}>Delete</button>}<span className="sp" />{!ro && m.ai && <button type="button" className="btn" onClick={() => close('ok')}>✓ Reviewed, OK</button>}{!ro && e && <button type="button" className="btn" onClick={() => close('new')}>New version from a note</button>}<button type="button" className="btn pri" onClick={() => close()}>Close</button></div></div>, true);
  const cur = api.data.concepts.get(k.id)!; const ms = cur.mockups || [];
  if (act === 'ok') await write(f => api.patch<Concept>('concepts', k.id, { mockups: ms.map(x => x.id === m.id ? { ...x, ai: false } : x) }, 'Mockup reviewed', f));
  if (act === 'del') await write(f => api.patch<Concept>('concepts', k.id, { mockups: ms.filter(x => x.id !== m.id) }, 'Mockup removed', f));
  if (act === 'new' && e) await makeMockup(cur, e.id, m);
}
export function ElementMocks({ k, elId }: { k: Concept; elId: string }) {
  const ms = (k.mockups || []).filter(m => m.target.id === elId);
  return <div className="elmk">{ms.map((m, i) => <button key={m.id} type="button" className="mkthumb" onClick={() => openMock(k, m)} aria-label={`Open mockup ${i + 1}`}><MockView m={{ ...m, screens: m.screens.slice(0, 1) }} />{m.ai && <span className="prov">AI</span>}</button>)}
    {api.canWrite && <button type="button" className="btn sm ghost" onClick={() => makeMockup(k, elId)}>{aiReady() ? '✦ ' : ''}Mockup</button>}</div>;
}

/* ---------- one-pager ---------- */
const opBoxes = () => { const t = api.data.settings.get('onepager') as unknown as OnePagerTemplate | undefined; return t?.boxes?.length === 6 ? t.boxes : OP_BOXES; };
export function OnePagerPanel({ k, fallback }: { k: Concept; fallback: ReactNode }) {
  useApi(); const ro = !api.canWrite; const op = k.onepager;
  const gen = async (ai: boolean) => { let p: OnePager;
    if (ai) { const r = await runAi<{ title: string; meta: string; stats: OnePager['stats']; boxes: { h: string; items: string[] }[] }>('one_pager', { conceptId: k.id }); if (!r?.boxes?.length) return;
      p = { title: r.title || k.title, meta: r.meta || '', stats: (r.stats || []).slice(0, 4).map(s => ({ k: String(s.k || ''), v: String(s.v || '[to clarify]'), src: s.src ? String(s.src) : undefined })), boxes: opBoxes().map((h, i) => ({ h, items: (r.boxes[i]?.items || ['[to clarify]']).map(String).slice(0, 4) })), engine: 'ai', ai: true, at: now() }; }
    else p = onePagerRules(k, allCards(), opBoxes());
    if (await write(f => api.patch<Concept>('concepts', k.id, { onepager: p }, `One-pager drafted (${ai ? 'AI' : 'rules'})${ai ? ' — awaiting review' : ''}`, f))) toast(ai ? 'Drafted. It stays marked AI-generated until you accept it.' : 'Drafted from the concept.'); };
  const accept = () => op && write(f => api.patch<Concept>('concepts', k.id, { onepager: { ...op, ai: false } }, 'One-pager reviewed and accepted', f));
  const discard = async () => { if (!op) return; const wasAi = op.ai; if (await write(f => api.patch<Concept>('concepts', k.id, { onepager: null as unknown as OnePager }, 'One-pager discarded', f)) && wasAi) aiFeedback('one_pager', k.title); };
  return <>
    <div className="opbar">{!ro && <><button type="button" className="btn sm" onClick={() => gen(false)}>{op ? 'Redraft' : 'Draft'} from the concept</button>{aiReady() && <button type="button" className="btn sm ai" onClick={() => gen(true)}>✦ Generate with AI</button>}<button type="button" className="btn sm ghost" onClick={opTemplate}>Box titles</button></>}
      <span className="sp" />{op?.ai && <span className="prov">AI-generated</span>}{op?.ai && !ro && <button type="button" className="btn sm" onClick={accept}>✓ Reviewed, OK</button>}{op && !ro && <button type="button" className="btn sm ghost" onClick={discard}>Discard</button>}
      <button type="button" className="btn sm" onClick={() => { document.body.classList.add('print-op'); window.print(); setTimeout(() => document.body.classList.remove('print-op'), 500); }}>Print / PDF</button></div>
    {op ? <article className="onepager"><header><span className="kick">{op.meta}</span><h2>{op.title}</h2></header>
      <div className="opstats">{op.stats.map((s, i) => <div key={i}><b>{s.v}</b><span>{s.k}{s.src ? ` · ${s.src}` : ''}</span></div>)}</div>
      <div className="opboxes">{op.boxes.map((b, i) => <section key={i}><h3><span>{i + 1}</span>{b.h}</h3><ul>{b.items.map((x, j) => <li key={j}>{x}</li>)}</ul></section>)}</div></article>
      : <><p className="hint">Live view built from the concept’s own data. Draft a one-pager to freeze and edit it.</p>{fallback}</>}</>;
}
async function opTemplate() {
  const cur = api.data.settings.get('onepager'); const b = await openModal<string[]>(close => <form onSubmit={e => { e.preventDefault(); const f = new FormData(e.currentTarget); close([0, 1, 2, 3, 4, 5].map(i => String(f.get(`b${i}`) || '').trim() || `Box ${i + 1}`)); }}><h3>One-pager boxes</h3><p className="hint">The six box titles every drafted one-pager uses, for the whole workspace.</p>
    {opBoxes().map((x, i) => <label key={i} className="field">Box {i + 1}<input name={`b${i}`} defaultValue={x} /></label>)}<div className="acts"><button type="button" className="btn ghost" onClick={() => close()}>Cancel</button><button className="btn pri">Save</button></div></form>);
  if (!b) return; await write(async f => cur ? api.patch<OnePagerTemplate>('settings', 'onepager', { boxes: b }, 'One-pager box titles changed', f) : (await api.req('POST', '/api/settings', { id: 'onepager', data: { boxes: b }, reason: 'One-pager box titles set' }), await api.poll(), true));
}

/* ---------- new concept from a text ---------- */
type FromText = { title: string; summary: Concept['summary']; elements: { name: string; desc: string }[]; flow: string[]; kpis: Concept['kpis']; external: string[]; questions: string[] };
export function ConceptFromText({ next }: { next: number }) {
  if (!aiReady()) return null;
  const go = async () => { const text = await openModal<string>(close => <form onSubmit={e => { e.preventDefault(); close(String(new FormData(e.currentTarget).get('t') || '')); }}><h3>✦ New concept from a text</h3><p className="hint">Paste a one-pager, workshop notes or a brief. The AI fills only what the text says; you review before anything is created.</p><label className="field">Text<textarea name="t" rows={12} required autoFocus /></label><div className="acts"><button type="button" className="btn ghost" onClick={() => close()}>Cancel</button><button className="btn ai">Draft the concept</button></div></form>, true);
    if (!text) return; const r = await runAi<FromText>('concept_from_text', { text }); if (!r) return;
    const ok = await openModal<boolean>(close => <div><h3>{r.title}</h3><p><b>{r.summary?.pill}</b></p>{r.summary?.problem && <p>{r.summary.problem}</p>}<h4>Service elements</h4><ul>{(r.elements || []).map((e, i) => <li key={i}><b>{e.name}</b> {e.desc}</li>)}</ul>{(r.questions || []).length > 0 && <><h4>Open questions</h4><ul>{r.questions.map(q => <li key={q}>{q}</li>)}</ul></>}
      <div className="acts"><button type="button" className="btn ghost" onClick={() => close(false)}>Discard</button><button type="button" className="btn pri" onClick={() => close(true)}>Create the concept (Drafted)</button></div></div>, true);
    if (!ok) { aiFeedback('concept_from_text', text.slice(0, 300)); return; }
    const b = blankConcept(next); const c = await write(() => api.create<Concept>('concepts', { ...b, title: r.title || 'New concept', summary: { ...b.summary!, ...(r.summary || {}) }, elements: (r.elements || []).map(e => ({ id: rid('el'), name: e.name, desc: e.desc || '', caps: [] })), flow: r.flow || [], kpis: r.kpis || [], external: r.external || [], questions: (r.questions || []).map(q => ({ id: rid('q'), q, impact: '', decision: '', state: 'open' as const })) }, '✦ Concept drafted from a text'));
    if (c) location.hash = conceptLink(c.id); };
  return <button type="button" className="btn sm ai" onClick={go}>✦ From a text</button>;
}

/* ---------- capabilities from a goal ---------- */
type Derived = { title: string; why: string; contribution: string; lanes: string[]; q: string; sel: boolean };
export function DeriveBtn({ g }: { g: Goal }) {
  if (!aiReady()) return null;
  const go = async () => { const r = await runAi<{ capabilities: Omit<Derived, 'sel'>[] }>('derive', { goalId: g.id }); if (!r) return; const lanes = new Set(api.data.lanes.keys());
    const list = (r.capabilities || []).map(c => ({ ...c, q: isQ(c.q) ? c.q : qAdd(qNow(), 1), lanes: (c.lanes || []).filter(l => lanes.has(l)), sel: true }));
    const pick = await openModal<Derived[]>(close => <DerivePick g={g} list={list} onDone={close} />, true); if (!pick) { aiFeedback('derive', g.title); return; } if (!pick.length) return;
    const ok = await write(async () => { for (const c of pick) await api.create<Card>('cards', { kind: 'capability', title: c.title, q: c.q, lanes: c.lanes, status: 'backlog', goal: g.id, concepts: [], deliverables: [], prereqs: [], spec: { goal: '', why: c.why, who: '', scope: [], ac: [], success: c.contribution ? [c.contribution] : [], out: [], notes: '' }, legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' }, ai: ['spec.why', 'spec.success'], aiPrev: { 'spec.why': '', 'spec.success': [] } } as Partial<Card>, `✦ Derived from goal ${g.id}`); return true; });
    if (ok) toast(`${pick.length} capability(ies) added to the backlog, linked to ${g.id}.`); };
  return <button type="button" className="btn sm ai" onClick={go}>✦ Derive capabilities</button>;
}
function DerivePick({ g, list, onDone }: { g: Goal; list: Derived[]; onDone: (v?: Derived[]) => void }) {
  const [s, setS] = useState(list); const up = (i: number, p: Partial<Derived>) => setS(s.map((x, j) => j === i ? { ...x, ...p } : x));
  return <div><h3>✦ Capabilities for {g.id} “{g.title}”</h3><p className="hint">They go to the backlog with the goal linked; the AI text stays marked until reviewed.</p>
    {s.map((c, i) => <div key={i} className="opt"><label className="chk"><input type="checkbox" checked={c.sel} onChange={e => up(i, { sel: e.target.checked })} /> <b>{qLabel(c.q)}</b></label><label className="field">Title<input value={c.title} onChange={e => up(i, { title: e.target.value })} /></label><p className="hint">{c.why} {c.contribution}</p></div>)}
    <div className="acts"><button type="button" className="btn ghost" onClick={() => onDone()}>Discard</button><button type="button" className="btn pri" onClick={() => onDone(s.filter(x => x.sel))}>Add selected</button></div></div>;
}
export function adminDsLink() { return <p><button type="button" className="btn sm" onClick={() => dsPanel()}>Design system for mockups…</button> <span className="hint">{getDs()?.name ? `Attached: ${getDs()!.name}` : 'None attached; mockups use generic patterns.'}</span></p>; }

/* ---------- off-strategy exception ---------- */
export function OffStrategy({ c }: { c: Card }) {
  useApi(); if (c.goal || c.kind === 'moment') return null; const ro = !api.canWrite;
  const rec = async () => { const r = await openModal<string>(close => <form onSubmit={e => { e.preventDefault(); close(String(new FormData(e.currentTarget).get('r') || '').trim()); }}><h3>Keep “{c.title}” off strategy</h3><p className="hint">It serves no strategic goal. Record why it stays; the reason goes into the log and the item is no longer flagged.</p><label className="field">Reason<textarea name="r" rows={3} required autoFocus /></label><div className="acts"><button type="button" className="btn ghost" onClick={() => close()}>Cancel</button><button className="btn pri">Record exception</button></div></form>);
    if (r) await write(f => api.patch<Card>('cards', c.id, { exception: { reason: r, by: api.name, at: now() } }, `Kept off strategy: ${r}`, f)); };
  return c.exception ? <p className="hint">Off strategy by decision — {c.exception.reason} <span>({c.exception.by}, {c.exception.at.slice(0, 10)})</span> {!ro && <button type="button" className="linkish" onClick={() => write(f => api.patch<Card>('cards', c.id, { exception: null as unknown as Card['exception'] }, 'Off-strategy exception removed', f))}>Remove</button>}</p>
    : <p className="warnline">Off strategy: link a goal, or {ro ? 'ask an editor to record an exception.' : <button type="button" className="linkish" onClick={rec}>record an exception with a reason</button>}</p>;
}

/* ---------- agent spec ---------- */
export function AgentSpecBtn({ c }: { c: Card }) {
  if (c.kind === 'moment') return null;
  const open = async () => { const md = agentSpec(c, allCards(), api.data.strategy.get('main'), [...api.data.extdeps.values()], api.data.concepts.get(c.concepts[0])?.title);
    await openModal(close => <div><h3>Agent spec</h3><p className="hint">A self-contained brief for a coding agent (Claude Code, Copilot, Cursor) or a Jira issue: why, scope, acceptance checklist, dependencies and your guardrails.</p><textarea className="mdout" readOnly rows={18} value={md} />
      <div className="acts"><button type="button" className="btn ghost" onClick={() => close()}>Close</button><button type="button" className="btn" onClick={() => { const u = URL.createObjectURL(new Blob([md], { type: 'text/markdown' })); const l = document.createElement('a'); l.href = u; l.download = `${c.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || c.id}.md`; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }}>Download .md</button><button type="button" className="btn pri" onClick={() => navigator.clipboard.writeText(md).then(() => toast('Copied.'), () => toast('The browser did not allow copying; select the text instead.'))}>Copy</button></div></div>, true); };
  return <button type="button" className="btn sm ghost" onClick={open}>Agent spec</button>;
}

/* ---------- workspace data: export and checked import ---------- */
type Report = { ok: boolean; errors: string[]; warnings: string[]; counts: Record<string, number> };
export function DataTools() {
  const [st, setSt] = useState<{ name: string; body: unknown; rep: Report } | null>(null);
  const pick = async (f?: File) => { if (!f) return; let body: unknown; try { body = JSON.parse(await f.text()); } catch { toast('The file is not valid JSON.'); return; }
    try { setSt({ name: f.name, body, rep: await api.req<Report>('POST', '/api/admin/import/check', body) }); } catch (e) { toast((e as Error).message); } };
  const run = async () => { if (!st) return; const ok = await openModal<boolean>(close => <div><h3>Replace the whole workspace?</h3><p>Everything in this workspace is replaced by “{st.name}”. A snapshot of the current state is taken first; restore it under Snapshots to undo the import.</p><div className="acts"><button type="button" className="btn ghost" onClick={() => close(false)}>Cancel</button><button type="button" className="btn pri" onClick={() => close(true)}>Replace the workspace</button></div></div>);
    if (!ok) return; try { const r = await api.req<{ snapshot: string }>('POST', '/api/admin/import', st.body); await api.load(); setSt(null); toast(`Imported. Undo: restore the snapshot taken just before (${r.snapshot.replace('_import.json', '')}).`); } catch (e) { toast((e as Error).message); } };
  return <><h2>Workspace data</h2><p className="hint">Download everything — records, log, trash and versions — as one JSON file, or import such a file into this workspace.</p>
    <div className="vrow"><a className="btn sm" href="/api/admin/export.json" download>Download JSON</a><label className="btn sm ghost filebtn">Import JSON…<input type="file" accept=".json,application/json" onChange={e => { pick(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
    {st && <div className="imprep"><p><b>{st.name}</b> — {st.rep.ok ? 'passed the check' : 'did not pass the check'}</p>
      <p className="hint">{Object.entries(st.rep.counts).filter(([, n]) => n).map(([c, n]) => `${c} ${n}`).join(' · ') || 'no records'}</p>
      {st.rep.errors.length > 0 && <ul className="checks">{st.rep.errors.map((x, i) => <li key={i} className="lv-FAIL"><b>FAIL</b> {x}</li>)}</ul>}
      {st.rep.warnings.length > 0 && <ul className="checks">{st.rep.warnings.map((x, i) => <li key={i} className="lv-WARN"><b>WARN</b> {x}</li>)}</ul>}
      <div className="vrow"><button type="button" className="btn sm ghost" onClick={() => setSt(null)}>Cancel</button>{st.rep.ok && <button type="button" className="btn sm pri" onClick={run}>Import…</button>}</div></div>}</>;
}
