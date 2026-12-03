import { STATUS, decisionDue, decisionLate, decisionOpen, decisionPriority, deliverablePeriod, qAdd, qIdx, qLabel, qNow, qRange, extConflict, type ExtDep, type Card, type Concept, type Decision, type Lane, type Strategy } from '@vantage/shared';
import type { Store } from './store.js';
/** executive export: one read-only HTML file, tabs work without JavaScript (radio buttons + CSS), so it opens in mail previews and on phones */
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
export interface Check { level: 'PASS' | 'WARN' | 'FAIL'; area: string; text: string }
export function integrity(store: Store): Check[] {
  const out: Check[] = []; const cards = new Map(store.list('cards').map(c => [c.id, c as unknown as Card])); const cons = new Map(store.list('concepts').map(c => [c.id, c as unknown as Concept]));
  const delivIds = new Set([...cons.values()].flatMap(c => c.deliverables.map(d => d.id)));
  cards.forEach(c => { c.prereqs.filter(p => !cards.has(p)).forEach(p => out.push({ level: 'FAIL', area: 'roadmap', text: `“${c.title}” depends on a deleted item (${p})` }));
    c.concepts.filter(k => !cons.has(k)).forEach(k => out.push({ level: 'FAIL', area: 'roadmap', text: `“${c.title}” links a deleted concept (${k})` }));
    c.deliverables.filter(d => !delivIds.has(d)).forEach(d => out.push({ level: 'WARN', area: 'roadmap', text: `“${c.title}” is bound to a deliverable that no longer exists (${d})` }));
    if (c.kind === 'moment' && c.pair && !(c.pair.type === 'card' ? cards.has(c.pair.id) : cons.has(c.pair.id))) out.push({ level: 'FAIL', area: 'moments', text: `“${c.title}” is paired with a deleted record` });
    if ((c.ai || []).length) out.push({ level: 'WARN', area: 'AI', text: `“${c.title}” has AI-generated content not yet reviewed` }); });
  store.list('decisions').forEach(d0 => { const d = d0 as unknown as Decision; d.cards.filter(id => !cards.has(id)).forEach(id => out.push({ level: 'FAIL', area: 'decisions', text: `“${d.title}” links a deleted item (${id})` })); if (decisionLate(d, cards)) out.push({ level: 'WARN', area: 'decisions', text: `“${d.title}” is late` }); });
  store.list('extdeps').forEach(x0 => { const x = x0 as unknown as ExtDep; x.cards.filter(id => !cards.has(id)).forEach(id => out.push({ level: 'WARN', area: 'external', text: `“${x.name}” links a deleted item (${id})` })); x.concepts.filter(id => !cons.has(id)).forEach(id => out.push({ level: 'WARN', area: 'external', text: `“${x.name}” links a deleted concept (${id})` }));
    const k = extConflict(x, [...cards.values()]); if (k) out.push({ level: 'WARN', area: 'external', text: `“${x.name}” (${x.org}) is expected ${k.due}, after “${k.card.title}” starts (${k.start})` }); });
  if (!out.length) out.push({ level: 'PASS', area: 'all', text: 'No problem found.' }); return out;
}
export const integrityCsv = (cs: Check[]) => '﻿level,area,text\r\n' + cs.map(c => [c.level, c.area, c.text].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
const CSS = `body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0A0A0A;background:#fff}.w{max-width:1200px;margin:0 auto;padding:16px}
.top{display:flex;justify-content:space-between;border-bottom:2px solid #0A0A0A;padding-bottom:8px;font-size:13px}.w>input{position:absolute;opacity:0}nav{display:flex;flex-wrap:wrap;border-bottom:1px solid #0A0A0A;margin:12px 0}
nav label{padding:10px 14px;cursor:pointer;font-weight:600;border-bottom:3px solid transparent}.p{display:none}TABCSS
h1{font-size:30px;line-height:1.1}h2{font-size:22px;margin-top:24px}table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0 16px}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f4f4f4}
.k{display:flex;flex-wrap:wrap;gap:24px;margin:16px 0}.k b{display:block;font-size:28px}.k span{font-size:12px}.tw{overflow-x:auto}.c{border:1px solid #0A0A0A;padding:3px 6px;margin:3px 0;font-size:12px}.c.done{background:#0A0A0A;color:#fff}
.late{color:#B00020;font-weight:700}.h{color:#555;font-size:12px}.tl td{min-width:140px}.mo{border:1.5px solid #0A0A0A;padding:4px 6px;margin:3px 0;font-size:12px}.toc a{display:block;padding:4px 0}
.con{border-top:2px solid #0A0A0A;margin-top:28px;padding-top:8px}.con:not(:target){display:none}.con:target~.toc{display:none}.back{font-size:13px}
@media print{.p{display:block!important;page-break-after:always}nav{display:none}.con{display:block!important}}`;
export function executiveHtml(store: Store, opts: { horizonEnd?: string } = {}): string {
  const now = qNow(); const s = store.get('strategy', 'main') as unknown as Strategy | undefined; const cards = store.list('cards').map(c => c as unknown as Card); const map = new Map(cards.map(c => [c.id, c]));
  const caps = cards.filter(c => c.kind !== 'moment'); const moments = cards.filter(c => c.kind === 'moment'); const lanes = store.list('lanes').map(l => l as unknown as Lane).sort((a, b) => a.order - b.order);
  const cons = store.list('concepts').map(c => c as unknown as Concept).sort((a, b) => a.priority - b.priority); const decs = store.list('decisions').map(d => d as unknown as Decision);
  const open = decs.filter(decisionOpen).map(d => ({ d, due: decisionDue(d, map), p: decisionPriority(d, map), late: decisionLate(d, map) })).sort((a, b) => (a.due.q ? qIdx(a.due.q) : 999) - (b.due.q ? qIdx(b.due.q) : 999));
  const pct = caps.length ? Math.round(100 * caps.filter(c => s?.goals.some(g => g.id === c.goal)).length / caps.length) : 0;
  const end = opts.horizonEnd || qAdd(now, 6); const tq = qRange(now, end);
  const exec = `<h1>${esc(s?.vision || 'Executive overview')}</h1><div class="k"><div><b>${pct}%</b><span>of roadmap work serves a strategic goal</span></div><div><b>${moments.filter(m => qIdx(m.q) >= qIdx(now)).length}</b><span>upcoming marketable moments</span></div><div><b>${open.length}</b><span>open decisions</span></div><div><b>${open.filter(x => x.late).length}</b><span>late decisions</span></div></div>
    <table><thead><tr><th>Goal</th><th>Measure</th><th>Items</th><th>Done</th></tr></thead><tbody>${(s?.goals || []).map(g => { const cs = caps.filter(c => c.goal === g.id); return `<tr><td><b>${esc(g.id)}</b> ${esc(g.title)}</td><td>${esc(g.measure)}${g.target ? ` · ${esc(g.target)}` : ''}</td><td>${cs.length}</td><td>${cs.filter(c => c.status === 'done').length}</td></tr>`; }).join('')}</tbody></table>
    <p class="h">Open the Timeline, Roadmap, Decisions and Concepts tabs above.</p>`;
  const surf = (m: Card) => { const p = m.pair?.type === 'card' ? map.get(m.pair.id) : undefined; return p?.lanes[0] || ''; };
  const rows = lanes.filter(l => moments.some(m => surf(m) === l.id));
  const timeline = `<h2>Timeline of marketable moments</h2><div class="tw"><table class="tl"><thead><tr><th>Surface</th>${tq.map(q => `<th>${qLabel(q)}</th>`).join('')}<th>Later</th></tr></thead><tbody>${rows.concat(moments.some(m => !surf(m)) ? [{ id: '', name: 'Other' } as Lane] : []).map(l => `<tr><th>${esc(l.name)}</th>${tq.map(q => `<td>${moments.filter(m => surf(m) === l.id && m.q === q).map(m => `<div class="mo"><b>◆ ${esc(m.title)}</b>${m.outcome ? `<div class="h">${esc(m.outcome)}</div>` : ''}</div>`).join('')}</td>`).join('')}<td class="h">${moments.some(m => surf(m) === l.id && qIdx(m.q) > qIdx(end)) ? 'in planning' : ''}</td></tr>`).join('')}</tbody></table></div>`;
  const qs = [...new Set(caps.map(c => c.q))].sort((a, b) => qIdx(a) - qIdx(b));
  const road = `<h2>Roadmap</h2><div class="tw"><table><thead><tr><th>Lane</th>${qs.map(q => `<th>${qLabel(q)}</th>`).join('')}</tr></thead><tbody>${lanes.map(l => `<tr><th>${esc(l.name)}</th>${qs.map(q => `<td>${caps.filter(c => c.lanes[0] === l.id && c.q === q).map(c => `<div class="c ${c.status}">${esc(c.title)} <span class="h">${esc(STATUS.find(x => x.id === c.status)?.label)}</span></div>`).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const qrows = cons.flatMap(k => k.questions.map(q => `<tr><td>${esc(k.title)}</td><td>${esc(q.q)}</td><td>${esc(q.impact)}</td><td>${esc(q.decision) || '—'}</td><td>${q.state === 'answered' ? 'Answered' : 'Open'}</td></tr>`)).join('');
  const dec = `<h2>Questions to decide</h2><table><thead><tr><th>Topic</th><th>Question</th><th>Impact</th><th>Decision</th><th>State</th></tr></thead><tbody>${qrows || '<tr><td colspan="5">None.</td></tr>'}</tbody></table>
    <h2>Open decisions</h2><table><thead><tr><th>Decision</th><th>Decision maker</th><th>Needed by</th><th>Priority</th><th>Status</th></tr></thead><tbody>${open.map(x => `<tr><td><b>${esc(x.d.title)}</b>${x.late ? '<div class="late">Late: it holds up delivery</div>' : ''}${x.d.consequence ? `<div class="h">If not decided: ${esc(x.d.consequence)}</div>` : ''}</td><td>${esc(x.d.maker) || '—'}</td><td>${x.due.q ? qLabel(x.due.q) + (x.due.fixed ? ' (fixed)' : '') : 'unscheduled'}</td><td>${x.p.level}</td><td>${esc(x.d.status)}</td></tr>`).join('') || '<tr><td colspan="5">None.</td></tr>'}</tbody></table>`;
  const shown = cons.filter(k => ['Reviewed', 'Accepted'].includes(k.status));
  const conHtml = (k: Concept) => `<article class="con" id="c-${esc(k.id)}"><a class="back" href="#">← All concepts</a><h2>${esc(k.title)}</h2><p><b>${esc(k.summary.pill)}</b></p><p class="h">${esc(k.status)}</p>
    <h3>Problem</h3><p>${esc(k.summary.problem)}</p><h3>Goal</h3><p>${esc(k.summary.goal)}</p><h3>Value</h3><p>${esc(k.summary.value)}</p>
    ${k.kpis.length ? `<h3>Success measures</h3><table><tr><th>Measure</th><th>Baseline</th><th>Target</th></tr>${k.kpis.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.base)}</td><td>${esc(x.target) || '[to clarify]'}</td></tr>`).join('')}</table>` : ''}
    ${k.elements.length ? `<h3>Service elements</h3><ul>${k.elements.map(e => `<li><b>${esc(e.name)}</b> — ${esc(e.desc)}</li>`).join('')}</ul>` : ''}
    ${k.deliverables.length ? `<h3>Schedule</h3><table><tr><th>Deliverable</th><th>Period</th><th>Done when</th></tr>${k.deliverables.map(d => { const p = deliverablePeriod(cards, d.id, d.plannedQ); return `<tr><td>${esc(d.name)}</td><td>${p.from ? qLabel(p.from) + (p.to !== p.from ? ' – ' + qLabel(p.to!) : '') : '—'}</td><td>${esc(d.exit)}</td></tr>`; }).join('')}</table>` : ''}</article>`;
  const conTab = `<h2>Concepts</h2><p class="h">Reviewed and Accepted concepts. Pick one to read it.</p>${shown.map(conHtml).join('')}<div class="toc">${shown.map(k => `<a href="#c-${esc(k.id)}">${esc(k.title)} — ${esc(k.status)}</a>`).join('') || 'None.'}</div>`;
  const tabs: [string, string, string][] = [['ex', 'Executive summary', exec], ['tl', 'Timeline', timeline], ['rd', 'Roadmap', road], ['dc', 'Decisions', dec], ['cn', 'Concepts', conTab]];
  const tabcss = tabs.map(([id]) => `#t-${id}:checked~nav label[for=t-${id}]{border-bottom-color:#0A0A0A}#t-${id}:checked~#p-${id}{display:block}`).join('') + '.con:target{display:block}body:has(.con:target) .p{display:none}body:has(.con:target) #p-cn{display:block}';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Executive overview</title><style>${CSS.replace('TABCSS', tabcss)}</style></head><body><div class="w">
<div class="top"><span><b>Vantage</b> · executive overview · read-only</span><span>${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
${tabs.map(([id], i) => `<input type="radio" name="t" id="t-${id}"${i ? '' : ' checked'}>`).join('')}<nav>${tabs.map(([id, l]) => `<label for="t-${id}">${l}</label>`).join('')}</nav>
${tabs.map(([id, , h]) => `<section class="p" id="p-${id}">${h}</section>`).join('')}</div></body></html>`;
}
