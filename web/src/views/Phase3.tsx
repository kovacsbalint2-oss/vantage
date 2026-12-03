import { useEffect, useState } from 'react';
import { qAdd, qLabel, qNow, type Card, type Graph, type GraphNode, type PiObjective, type PiScope, type Skill } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { aiFeedback, aiReady, runAi } from '../aiui';
import { openModal, toast, write } from '../ui';
import { rid } from '../components/kit';
import { openCard } from './CardDrawer';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean);

/* ---------- PI Input Scope ---------- */
type Draft = { objectives: PiObjective[]; engine: 'rules' | 'ai' };
const fromAi = (o: Record<string, unknown>): PiObjective => ({ title: String(o.title || ''), context: String(o.context || ''), caps: (o.caps as string[]) || [], krs: ((o.krs as unknown[]) || []).map(k => typeof k === 'string' ? { t: k, status: 'proposal' as const } : k as PiObjective['krs'][number]), prio: String(o.prio || ''), deps: String(o.deps || ''), deadline: String(o.deadline || ''), clarify: String(o.clarify || ''), goal: String(o.goal || '') });
export function PiScopeView() {
  const a = useApi(); const [pi, setPi] = useState(() => qAdd(qNow(), 1)); const saved = a.data.piscopes.get(`pi-${pi}`);
  const [d, setD] = useState<Draft | null>(null); const [undo, setUndo] = useState<{ d: Draft | null; ai: boolean }[]>([]);
  const load = () => saved ? { objectives: saved.objectives, engine: saved.engine } : null;
  useEffect(() => { setD(load()); setUndo([]); }, [pi]); useEffect(() => { if (saved && !d) setD(load()); }, [saved?.rev]);
  const ro = !a.canWrite; const cards = [...a.data.cards.values()].filter(c => c.q === pi && c.kind !== 'moment'); const goals = a.data.strategy.get('main')?.goals || [];
  const put = (n: Draft | null, ai = false) => { setUndo([...undo, { d, ai }].slice(-20)); setD(n); };
  const rules = async () => { try { const r = await api.req<Draft>('GET', `/api/pi/${pi}/draft`); put(r); } catch (e) { toast((e as Error).message); } };
  const ai = async (instruction = '') => { const r = await runAi<{ objectives: Record<string, unknown>[] }>('pi_scope', { pi, instruction }); if (r?.objectives) { put({ objectives: r.objectives.map(fromAi), engine: 'ai' }, true); toast('AI draft ready. Review it before saving.'); } };
  const redraft = async () => { const i = await openModal<string>(close => <form onSubmit={e => { e.preventDefault(); close(String(new FormData(e.currentTarget).get('i') || '')); }}><h3>✦ Redraft with an instruction</h3><label className="field">What should change?<textarea name="i" rows={3} required autoFocus placeholder="e.g. merge the two fleet objectives; keep key results measurable" /></label><div className="acts"><button type="button" className="btn ghost" onClick={() => close()}>Cancel</button><button className="btn ai">Redraft</button></div></form>); if (i) ai(i); };
  const back = () => { const l = undo[undo.length - 1]; if (!l) return; setUndo(undo.slice(0, -1)); setD(l.d); if (l.ai || d?.engine === 'ai') aiFeedback('pi_scope', `PI ${pi}`); };
  const save = async () => { if (!d) return; const body = { pi, objectives: d.objectives, engine: d.engine, history: [...(saved?.history || []), { at: new Date().toISOString(), by: api.name, request: d.engine, changes: [`${d.objectives.length} objective(s)`] }] };
    const ok = await write(async f => saved ? api.patch<PiScope>('piscopes', saved.id, body, `PI ${pi} input scope saved`, f) : (await api.req<PiScope>('POST', '/api/piscopes', { data: body, id: `pi-${pi}`, reason: `PI ${pi} input scope created` }), await api.poll(), true)); if (ok) toast('Saved.'); };
  const set = (i: number, p: Partial<PiObjective>) => d && setD({ ...d, objectives: d.objectives.map((o, j) => j === i ? { ...o, ...p } : o) });
  const count = new Map<string, number>(); d?.objectives.forEach(o => o.caps.forEach(c => count.set(c, (count.get(c) || 0) + 1)));
  const none = cards.filter(c => !count.get(c.id)), many = cards.filter(c => (count.get(c.id) || 0) > 1); const title = (id: string) => a.data.cards.get(id)?.title || id;
  return <section className="view"><h1>PI input scope</h1>
    <div className="vrow"><label className="field inl">PI<select value={pi} onChange={e => setPi(e.target.value)}>{[-1, 0, 1, 2, 3].map(n => qAdd(qNow(), n)).map(q => <option key={q} value={q}>{qLabel(q)}</option>)}</select></label>
      {!ro && <><button type="button" className="btn sm" onClick={rules}>Draft from the roadmap</button>{aiReady() && <><button type="button" className="btn sm ai" onClick={() => ai()}>✦ AI draft</button>{d && <button type="button" className="btn sm ghost" onClick={redraft}>✦ Redraft…</button>}</>}<button type="button" className="btn sm ghost" disabled={!undo.length} onClick={back}>Undo</button><span className="sp" /><button type="button" className="btn sm pri" disabled={!d} onClick={save}>Save</button></>}</div>
    <p className="hint">{cards.length} roadmap item(s) planned for {qLabel(pi)}. {saved ? `Saved ${new Date(saved.updatedAt).toLocaleString('en-GB')} by ${saved.updatedBy}.` : 'Not saved yet.'}{d ? ` Source: ${d.engine === 'ai' ? 'AI draft — review it' : 'rules'}.` : ''}</p>
    {d && (none.length > 0 || many.length > 0) && <div className="warnline">{none.length > 0 && <p>Under no objective: {none.map(c => <button key={c.id} type="button" className="linkish" onClick={() => openCard(c.id)}>{c.title}</button>)}</p>}{many.length > 0 && <p>Under several objectives: {many.map(c => c.title).join(', ')}</p>}</div>}
    {!d ? <p className="empty">No scope for {qLabel(pi)} yet. {!ro && 'Start with a draft from the roadmap.'}</p> : <>
      <div className="pitbl">{d.objectives.map((o, i) => <article key={i} className="piobj"><div className="vrow"><b>Objective {i + 1}</b><span className="sp" />{!ro && <button type="button" className="linkish" onClick={() => put({ ...d, objectives: d.objectives.filter((_, j) => j !== i) })}>Remove</button>}</div>
        <label className="field">Title<input value={o.title} readOnly={ro} onChange={e => set(i, { title: e.target.value })} /></label>
        <label className="field">Solution context<textarea rows={3} value={o.context} readOnly={ro} onChange={e => set(i, { context: e.target.value })} /></label>
        <label className="field">Key results <span className="hint">one per line</span><textarea rows={3} value={o.krs.map(k => k.t).join('\n')} readOnly={ro} onChange={e => set(i, { krs: lines(e.target.value).map(t => ({ t, status: o.krs.find(k => k.t === t)?.status || 'proposal' })) })} /></label>
        <div className="grid2"><label className="field">Priority<input value={o.prio} readOnly={ro} onChange={e => set(i, { prio: e.target.value })} /></label><label className="field">Strategic goal<select value={o.goal} disabled={ro} onChange={e => set(i, { goal: e.target.value })}><option value="">—</option>{goals.map(g => <option key={g.id} value={g.id}>{g.id} {g.title}</option>)}</select></label>
          <label className="field">Dependencies<input value={o.deps} readOnly={ro} onChange={e => set(i, { deps: e.target.value })} /></label><label className="field">Deadline<input value={o.deadline} readOnly={ro} onChange={e => set(i, { deadline: e.target.value })} /></label></div>
        <label className="field">To clarify<input value={o.clarify} readOnly={ro} onChange={e => set(i, { clarify: e.target.value })} /></label>
        <fieldset className="caps"><legend>Capabilities</legend>{cards.map(c => <label key={c.id} className="chk"><input type="checkbox" disabled={ro} checked={o.caps.includes(c.id)} onChange={e => set(i, { caps: e.target.checked ? [...o.caps, c.id] : o.caps.filter(x => x !== c.id) })} /> {c.title}</label>)}</fieldset></article>)}</div>
      {!ro && <button type="button" className="btn sm ghost" onClick={() => put({ ...d, objectives: [...d.objectives, { title: '', context: '', caps: [], krs: [], prio: '', deps: '', deadline: '', clarify: '', goal: '' }] })}>+ Objective</button>}
      <h2>Export</h2><div className="vrow"><button type="button" className="btn sm" onClick={() => copyHtml(piHtml(pi, d.objectives, title))}>Copy for Confluence</button><button type="button" className="btn sm" onClick={() => download(`PI-${pi}.doc`, docWrap(`PI ${qLabel(pi)}`, piHtml(pi, d.objectives, title)), 'application/msword')}>Word (.doc)</button><button type="button" className="btn sm" onClick={() => printHtml(`PI ${qLabel(pi)}`, piHtml(pi, d.objectives, title))}>PDF (print)</button></div></>}
  </section>;
}
function piHtml(pi: string, os: PiObjective[], title: (id: string) => string) {
  return `<h1>PI ${esc(qLabel(pi))} — input scope</h1><table border="1" cellpadding="6" style="border-collapse:collapse"><thead><tr><th>#</th><th>Objective and solution context</th><th>Key results</th><th>Capabilities</th><th>Priority</th><th>Goal</th><th>Dependencies</th><th>Deadline</th><th>To clarify</th></tr></thead><tbody>${os.map((o, i) => `<tr><td>${i + 1}</td><td><b>${esc(o.title)}</b><br>${esc(o.context)}</td><td><ul>${o.krs.map(k => `<li>${esc(k.t)}</li>`).join('')}</ul></td><td><ul>${o.caps.map(c => `<li>${esc(title(c))}</li>`).join('')}</ul></td><td>${esc(o.prio)}</td><td>${esc(o.goal)}</td><td>${esc(o.deps)}</td><td>${esc(o.deadline)}</td><td>${esc(o.clarify)}</td></tr>`).join('')}</tbody></table>`;
}
const docWrap = (t: string, body: string) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(t)}</title><style>body{font-family:Arial,sans-serif;font-size:11pt}table{border-collapse:collapse}td,th{vertical-align:top;border:1px solid #000;padding:6px}</style></head><body>${body}</body></html>`;
async function copyHtml(html: string) { try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([html.replace(/<[^>]+>/g, ' ')], { type: 'text/plain' }) })]); toast('Copied. Paste it into the Confluence page.'); } catch { toast('The browser did not allow copying. Use the Word export instead.'); } }
function download(name: string, text: string, type: string) { const u = URL.createObjectURL(new Blob([text], { type })); const l = document.createElement('a'); l.href = u; l.download = name; l.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); }
function printHtml(t: string, body: string) { const w = window.open('', '_blank'); if (!w) { toast('The browser blocked the print window.'); return; } w.document.write(docWrap(t, body)); w.document.close(); setTimeout(() => { w.focus(); w.print(); }, 300); }

/* ---------- AI guidelines (skills) ---------- */
export function SkillsView() {
  const a = useApi(); const admin = a.me.role === 'admin'; const ks = [...a.data.skills.values()].sort((x, y) => x.title.localeCompare(y.title));
  return <section className="view"><h1>AI guidelines</h1><p className="hint">Each AI feature follows its guideline. When someone rejects an AI answer, Vantage asks why; the feedback is sent with the next calls and can be folded into the guideline.</p>
    {!a.me.ai && <p className="warnline">AI is not configured on the server (AI_PROVIDER). The guidelines can still be edited.</p>}
    {ks.map(k => <SkillCard key={k.id} k={k} admin={admin} />)}</section>;
}
function SkillCard({ k, admin }: { k: Skill; admin: boolean }) {
  const [t, setT] = useState(k.text); const [ex, setEx] = useState(k.examples.join('\n')); useEffect(() => { setT(k.text); setEx(k.examples.join('\n')); }, [k.rev]);
  const open = k.feedback.filter(f => !f.applied); const changed = t !== k.text || ex !== k.examples.join('\n');
  const improve = async () => { toast('✦ Improving the guideline…'); let r: { text: string; changes?: string[] }; try { r = await api.req('POST', `/api/ai-improve/${k.id}`, {}); } catch (e) { toast((e as Error).message); return; }
    const nt = await openModal<string>(close => <ImproveForm k={k} r={r} onDone={close} />, true); if (!nt) return;
    if (await write(f => api.patch<Skill>('skills', k.id, { text: nt, feedback: k.feedback.map(x => x.applied ? x : { ...x, applied: true }) }, `Guideline improved from ${open.length} feedback item(s)`, f))) toast('Guideline updated. The previous version is in the log.'); };
  return <article className="skill"><h2>{k.title}</h2><p className="hint">{k.where}</p>
    <label className="field">Guideline<textarea rows={5} value={t} readOnly={!admin} onChange={e => setT(e.target.value)} /></label>
    <label className="field">Good examples <span className="hint">one per line</span><textarea rows={3} value={ex} readOnly={!admin} onChange={e => setEx(e.target.value)} /></label>
    {admin && <div className="vrow"><span className="sp" /><button type="button" className="btn sm pri" disabled={!changed} onClick={async () => { if (await write(f => api.patch<Skill>('skills', k.id, { text: t, examples: lines(ex) }, 'Guideline edited', f))) toast('Saved.'); }}>Save</button></div>}
    <div className="fbbox"><div className="fbhead"><span className="kick">Feedback</span><b>{open.length}</b><span className="hint">open · {k.feedback.length - open.length} folded in</span>{admin && open.length > 0 && a_ai() && <button type="button" className="btn sm ai" onClick={improve}>✦ Improve from feedback</button>}</div>
      {k.feedback.length ? <ul>{k.feedback.slice(-6).reverse().map((f, i) => <li key={i} className={f.applied ? 'applied' : ''}><b>{f.reasons.join(', ') || 'Note'}</b>{f.note ? ` — ${f.note}` : ''} <span className="hint">{f.at.slice(0, 10)} · {f.by}{f.applied ? ' · folded in' : ''}</span></li>)}</ul> : <p className="hint">No feedback yet.</p>}</div></article>;
}
const a_ai = () => !!api.me.ai;
function ImproveForm({ k, r, onDone }: { k: Skill; r: { text: string; changes?: string[] }; onDone: (v?: string) => void }) {
  const [t, setT] = useState(r.text || '');
  return <div><h3>✦ Improve “{k.title}”</h3><div className="cmp"><div><span className="kick">Current</span><p className="pre">{k.text || '(empty)'}</p></div><div><span className="kick">Proposed</span><textarea rows={8} value={t} onChange={e => setT(e.target.value)} /></div></div>
    {(r.changes || []).length > 0 && <ul>{r.changes!.map(c => <li key={c}>{c}</li>)}</ul>}
    <div className="acts"><button type="button" className="btn ghost" onClick={() => onDone()}>Keep current</button><button type="button" className="btn pri" disabled={!t.trim()} onClick={() => onDone(t.trim())}>Apply to the guideline</button></div></div>;
}

/* ---------- Admin tools: moments, Jira, executive export ---------- */
type Mom = { cardId: string; title: string; outcome: string; surface: string; sel: boolean };
export function AdminTools() {
  const a = useApi(); const [moms, setMoms] = useState<Mom[] | null>(null); const [jq, setJq] = useState(qNow()); const [chk, setChk] = useState<{ level: string; area: string; text: string }[] | null>(null);
  const refresh = async () => { const r = await runAi<{ moments: Omit<Mom, 'sel'>[] }>('moments', {}); if (r) setMoms((r.moments || []).filter(m => a.data.cards.has(m.cardId)).map(m => ({ ...m, sel: true }))); };
  const approve = async () => { const pick = (moms || []).filter(m => m.sel); if (!pick.length) return;
    const ok = await write(async () => { for (const m of pick) { const c = a.data.cards.get(m.cardId)!; await api.create<Card>('cards', { kind: 'moment', title: m.title, q: c.q, lanes: c.lanes, status: 'backlog', outcome: m.outcome, pair: { type: 'card', id: c.id }, concepts: c.concepts, deliverables: [], prereqs: [], spec: { goal: m.outcome, why: '', who: '', scope: [], ac: [], success: [], out: [], notes: '' }, legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' }, ai: ['title'], aiPrev: {} } as Partial<Card>, `Marketable moment approved for “${c.title}”`); } return true; });
    if (ok) { toast(`${pick.length} moment(s) added to the roadmap.`); setMoms(null); } };
  const jira = async (path: string, body?: unknown) => { try { const r = await api.req<Record<string, number>>('POST', path, body); toast(Object.entries(r).filter(([k]) => k !== 'ok').map(([k, v]) => `${k}: ${v}`).join(' · ')); } catch (e) { toast((e as Error).message); } };
  const check = async () => { try { setChk(await api.req('GET', '/api/export/check')); } catch (e) { toast((e as Error).message); } };
  const fail = chk?.some(c => c.level === 'FAIL');
  return <>
    <h2>Executive export</h2><p className="hint">A single HTML file that works without scripts: summary, timeline, roadmap, decisions, reviewed concepts. It is blocked while the data integrity check fails.</p>
    <div className="vrow"><button type="button" className="btn sm" onClick={check}>Run the integrity check</button>{chk && !fail && <a className="btn sm pri" href="/api/export/executive" download>Download executive HTML</a>}<a className="btn sm ghost" href="/api/export/integrity.csv" download>Integrity CSV</a></div>
    {chk && <ul className="checks">{chk.length ? chk.map((c, i) => <li key={i} className={`lv-${c.level}`}><b>{c.level}</b> {c.area}: {c.text}</li>) : <li className="lv-PASS"><b>PASS</b> No problems found.</li>}</ul>}
    {fail && <p className="warnline">Fix the FAIL items first. <a href="/api/export/executive?force=1" download>Export anyway</a> (the file will contain the broken links).</p>}
    <h2>Marketable moments</h2><p className="hint">The AI proposes customer-visible moments for future capabilities that have none. Approved moments are paired with their capability and move with it.</p>
    {aiReady() ? <button type="button" className="btn sm ai" onClick={refresh}>✦ Refresh moments</button> : <p className="hint">Needs the AI connection.</p>}
    {moms && (moms.length ? <div className="moms">{moms.map((m, i) => { const up = (p: Partial<Mom>) => setMoms(moms.map((x, j) => j === i ? { ...x, ...p } : x)); return <div key={i} className="opt"><label className="chk"><input type="checkbox" checked={m.sel} onChange={e => up({ sel: e.target.checked })} /> for “{a.data.cards.get(m.cardId)?.title}” ({qLabel(a.data.cards.get(m.cardId)!.q)})</label><label className="field">Title<input value={m.title} onChange={e => up({ title: e.target.value })} /></label><label className="field">What customers notice<input value={m.outcome} onChange={e => up({ outcome: e.target.value })} /></label></div>; })}
      <div className="vrow"><button type="button" className="btn sm ghost" onClick={() => { setMoms(null); aiFeedback('moments', 'Marketable moments'); }}>Discard</button><span className="sp" /><button type="button" className="btn sm pri" onClick={approve}>Approve selected</button></div></div> : <p className="hint">Every future capability already has a moment.</p>)}
    <h2>Jira</h2>{a.me.jira ? <><p className="hint">Export creates or updates one issue per roadmap item of the quarter and links prerequisites as “Blocks”. Sync runs both ways: status comes from Jira; a title changed on one side wins, a title changed on both sides waits for you below. Set JIRA_SYNC_MINUTES on the server to sync automatically.</p><div className="vrow"><select value={jq} onChange={e => setJq(e.target.value)} aria-label="Quarter">{[0, 1, 2, 3].map(n => qAdd(qNow(), n)).map(q => <option key={q} value={q}>{qLabel(q)}</option>)}</select><button type="button" className="btn sm" onClick={() => jira('/api/jira/export', { q: jq })}>Export to Jira</button><button type="button" className="btn sm ghost" onClick={() => jira('/api/jira/sync', {})}>Sync now</button></div><JiraConflicts /></>
      : <p className="hint">Jira is not configured. Set JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN and JIRA_PROJECT on the server.</p>}
  </>;
}

/* ---------- Dependency finder ---------- */
type Edge = { a: string; b: string; kind: 'prerequisite' | 'related'; label: string; evidence: string; confidence: string; sel: boolean };
export function DepFinder() {
  const a = useApi(); if (!aiReady()) return null;
  const go = async () => { const r = await runAi<{ edges: Omit<Edge, 'sel'>[] }>('dependencies', {}); if (!r) return; const es = (r.edges || []).filter(e => a.data.concepts.has(e.a) && a.data.concepts.has(e.b) && e.a !== e.b).map(e => ({ ...e, sel: e.confidence !== 'low' }));
    if (!es.length) { toast('No new dependencies found.'); return; } const pick = await openModal<Edge[]>(close => <EdgePick es={es} onDone={close} />, true); if (!pick) { aiFeedback('dependencies', 'Dependency finder'); return; } if (!pick.length) return;
    const g = a.data.graph.get('main') || { nodes: [] as GraphNode[], edges: [] as Graph['edges'] }; const nodes = [...g.nodes]; const node = (cid: string) => { let n = nodes.find(x => x.ref?.id === cid); if (!n) { n = { id: rid('n'), kind: 'concept', ref: { type: 'concept', id: cid }, label: a.data.concepts.get(cid)!.title, x: 40 + (nodes.length % 4) * 230, y: 40 + Math.floor(nodes.length / 4) * 90 }; nodes.push(n); } return n.id; };
    const edges = [...g.edges, ...pick.map(e => ({ id: rid('e'), a: node(e.a), b: node(e.b), kind: e.kind, label: e.label }))];
    const ok = await write(async f => a.data.graph.get('main') ? api.patch<Graph>('graph', 'main', { nodes, edges }, `✦ ${pick.length} dependency link(s) accepted`, f) : (await api.req('POST', '/api/graph', { id: 'main', data: { nodes, edges }, reason: 'Map created by the dependency finder' }), await api.poll(), true));
    if (ok) toast(`${pick.length} link(s) added to the map.`); };
  return <button type="button" className="btn sm ai" onClick={go}>✦ Find dependencies</button>;
}
function EdgePick({ es, onDone }: { es: Edge[]; onDone: (v?: Edge[]) => void }) {
  const [s, setS] = useState(es); const t = (id: string) => api.data.concepts.get(id)?.title || id;
  return <div><h3>✦ Proposed dependencies</h3><p className="hint">Each link comes with the evidence the AI found. Accept only what you can confirm.</p>
    {s.map((e, i) => <label key={i} className="chk opt"><input type="checkbox" checked={e.sel} onChange={x => setS(s.map((y, j) => j === i ? { ...y, sel: x.target.checked } : y))} /> <span><b>{t(e.a)}</b> {e.kind === 'prerequisite' ? 'needs' : 'relates to'} <b>{t(e.b)}</b> — {e.label} <span className="hint">({e.confidence}) {e.evidence}</span></span></label>)}
    <div className="acts"><button type="button" className="btn ghost" onClick={() => onDone()}>Discard</button><button type="button" className="btn pri" onClick={() => onDone(s.filter(x => x.sel))}>Add selected to the map</button></div></div>;
}

/* ---------- What's new, Help ---------- */
const NEWS: [string, string[]][] = [
  ['0.1.0 — accounts and the first release', ['Optional accounts mode: everyone signs in with e-mail and password; admins create accounts with roles, reset passwords and disable accounts.', 'Docker image and release notes for every tagged version.']],
  ['Phase 6 — Jira, both ways', ['Sync with Jira Cloud on demand or every few minutes: status comes from Jira, prerequisites become “Blocks” links.', 'A title changed on one side wins; changed on both sides, nothing is overwritten — an admin keeps one of them, on the item or under Admin.']],
  ['Phase 5 — your data, your exports', ['Download the whole workspace as JSON, and import such a file after a check; a snapshot is taken first, so an import can be undone.', 'Export one concept or all concepts as a read-only HTML page with mockups, schedule, dependencies and the one-pager.']],
  ['Phase 4 — external dependencies, mockups, one-pagers', ['External dependencies with exposure set by a person (with a reason), timing-conflict check, CSV, and a flag on affected roadmap items.', 'Mockup generator for service elements, following an attached design system (JSON, Markdown, text or CSS variables).', 'One-pager drafted from the concept or with AI, with workspace box titles; printable.', '✦ New concept from a text, and ✦ capabilities derived from a strategic goal.', 'Agent spec: a Markdown brief per capability for coding agents.', 'Off-strategy items can be kept by decision, with a recorded reason.']],
  ['Phase 3 — AI, PI scope, exports', ['✦ Capability writer, split, legal assessment and per-field change on roadmap items; AI content stays marked until a person reviews it.', '✦ Decision preparation, and roadmap update proposals after a decision is recorded.', 'PI input scope: draft from the roadmap or with AI, edit, export to Confluence, Word or PDF.', 'AI guidelines with team feedback, and “Improve from feedback”.', 'Marketable moments, dependency finder, Jira export and import, executive HTML export behind an integrity check.']],
  ['Phase 2 — concepts and decisions', ['Concept pages with six tabs, deliverables bound to roadmap items, versions.', 'Decisions with due quarter, priority, preparation and delay scenarios.', 'Dependency map, proposals with undo.']],
  ['Phase 1 — the roadmap', ['Delivery grid with drag and drop, reasons and impact on every move.', 'Change feed, field-level merge, log, trash and snapshots.']],
];
export function WhatsNewView() { return <section className="view prose"><h1>What’s new</h1>{NEWS.map(([h, l]) => <section key={h}><h2>{h}</h2><ul>{l.map(x => <li key={x}>{x}</li>)}</ul></section>)}</section>; }
export function HelpView() {
  return <section className="view prose"><h1>Help</h1>
    <h2>Roles</h2><p>Everyone can read. Editors write after giving their name. Admins approve proposals, run AI features, take snapshots and export.</p>
    <h2>Moving work</h2><p>Drag an item to another quarter. Vantage asks for the reason and shows what else moves with it: dependents and paired moments.</p>
    <h2>Conflicts</h2><p>Two people can edit the same record. Changes to different fields merge; if you both changed the same field, you choose which value stays.</p>
    <h2>AI</h2><p>AI never changes data on its own. Every answer is a proposal you review; accepted AI text stays marked until someone marks it reviewed or discards it. Green legal status is never suggested. When you reject an answer, tell the AI why — it learns from the feedback.</p>
    <h2>Keyboard</h2><p><kbd>/</kbd> opens search. <kbd>Esc</kbd> closes a panel or dialog.</p>
    <h2>Safety</h2><p>Deleted records go to the trash and can be restored. A snapshot is taken every day and before every restore.</p></section>;
}

/** title conflicts between Vantage and Jira; a person keeps one side */
export function JiraConflicts({ only }: { only?: string }) {
  const a = useApi(); const list = [...a.data.cards.values()].filter(c => c.jira?.conflict && (!only || c.id === only)); if (!list.length) return null; const admin = a.me.role === 'admin';
  const keep = async (id: string, k: 'vantage' | 'jira') => { try { await api.req('POST', '/api/jira/resolve', { cardId: id, keep: k }); await api.poll(); toast('Resolved.'); } catch (e) { toast((e as Error).message); } };
  return <div className="jconf">{!only && <h3>Title conflicts ({list.length})</h3>}{list.map(c => <div key={c.id} className="warnline"><p><b>Jira {c.jira!.key}</b>: the title changed on both sides since the last sync.</p><p>Vantage: “{c.jira!.conflict!.vantage}”<br />Jira: “{c.jira!.conflict!.jira}”</p>
    {admin ? <div className="vrow"><button type="button" className="btn sm" onClick={() => keep(c.id, 'vantage')}>Keep the Vantage title</button><button type="button" className="btn sm" onClick={() => keep(c.id, 'jira')}>Take the Jira title</button></div> : <p className="hint">An admin decides which title stays.</p>}</div>)}</div>;
}
