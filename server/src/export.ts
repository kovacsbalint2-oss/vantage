import {
  STATUS,
  decisionDue,
  decisionLate,
  decisionOpen,
  decisionPriority,
  deliverablePeriod,
  qAdd,
  qIdx,
  qLabel,
  qNow,
  qRange,
  extConflict,
  extItems,
  mockupHtml,
  MOCK_CSS,
  type Card,
  type Concept,
  type DesignSystem,
  type ExtDep,
  type Goal,
  type Lane,
  type Strategy,
} from '@vantage/shared';
import { designSystem } from './settings.js';
import type { Store } from './store.js';
/** executive export: one read-only HTML file, tabs work without JavaScript (radio buttons + CSS), so it opens in mail previews and on phones */
const esc = (s: unknown) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export interface Check {
  level: 'PASS' | 'WARN' | 'FAIL';
  area: string;
  text: string;
}
export function integrity(store: Store): Check[] {
  const out: Check[] = [];
  const cards = new Map(store.list('cards').map(c => [c.id, c]));
  const cons = new Map(store.list('concepts').map(c => [c.id, c]));
  const delivIds = new Set([...cons.values()].flatMap(c => c.deliverables.map(d => d.id)));
  cards.forEach(c => {
    c.prereqs
      .filter(p => !cards.has(p))
      .forEach(p =>
        out.push({ level: 'FAIL', area: 'roadmap', text: `“${c.title}” depends on a deleted item (${p})` }),
      );
    c.concepts
      .filter(k => !cons.has(k))
      .forEach(k => out.push({ level: 'FAIL', area: 'roadmap', text: `“${c.title}” links a deleted concept (${k})` }));
    c.deliverables
      .filter(d => !delivIds.has(d))
      .forEach(d =>
        out.push({
          level: 'WARN',
          area: 'roadmap',
          text: `“${c.title}” is bound to a deliverable that no longer exists (${d})`,
        }),
      );
    if (c.kind === 'moment' && c.pair && !(c.pair.type === 'card' ? cards.has(c.pair.id) : cons.has(c.pair.id)))
      out.push({ level: 'FAIL', area: 'moments', text: `“${c.title}” is paired with a deleted record` });
    if ((c.ai || []).length)
      out.push({ level: 'WARN', area: 'AI', text: `“${c.title}” has AI-generated content not yet reviewed` });
  });
  store.list('decisions').forEach(d0 => {
    const d = d0;
    d.cards
      .filter(id => !cards.has(id))
      .forEach(id => out.push({ level: 'FAIL', area: 'decisions', text: `“${d.title}” links a deleted item (${id})` }));
    if (decisionLate(d, cards)) out.push({ level: 'WARN', area: 'decisions', text: `“${d.title}” is late` });
  });
  store.list('extdeps').forEach(x0 => {
    const x = x0;
    x.cards
      .filter(id => !cards.has(id))
      .forEach(id => out.push({ level: 'WARN', area: 'external', text: `“${x.name}” links a deleted item (${id})` }));
    x.concepts
      .filter(id => !cons.has(id))
      .forEach(id =>
        out.push({ level: 'WARN', area: 'external', text: `“${x.name}” links a deleted concept (${id})` }),
      );
    const k = extConflict(x, [...cards.values()]);
    if (k)
      out.push({
        level: 'WARN',
        area: 'external',
        text: `“${x.name}” (${x.org}) is expected ${k.due}, after “${k.card.title}” starts (${k.start})`,
      });
  });
  if (!out.length) out.push({ level: 'PASS', area: 'all', text: 'No problem found.' });
  return out;
}
export const integrityCsv = (cs: Check[]) =>
  '﻿level,area,text\r\n' +
  cs.map(c => [c.level, c.area, c.text].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
const CSS = `body{margin:0;font:15px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#0A0A0A;background:#fff}.w{max-width:1200px;margin:0 auto;padding:16px}
.top{display:flex;justify-content:space-between;border-bottom:2px solid #0A0A0A;padding-bottom:8px;font-size:13px}.w>input{position:absolute;opacity:0}nav{display:flex;flex-wrap:wrap;border-bottom:1px solid #0A0A0A;margin:12px 0}
nav label{padding:10px 14px;cursor:pointer;font-weight:600;border-bottom:3px solid transparent}.p{display:none}TABCSS
h1{font-size:30px;line-height:1.1}h2{font-size:22px;margin-top:24px}table{border-collapse:collapse;width:100%;font-size:13px;margin:8px 0 16px}th,td{border:1px solid #ccc;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f4f4f4}
.k{display:flex;flex-wrap:wrap;gap:24px;margin:16px 0}.k b{display:block;font-size:28px}.k span{font-size:12px}.tw{overflow-x:auto}.c{border:1px solid #0A0A0A;padding:3px 6px;margin:3px 0;font-size:12px}.c.done{background:#0A0A0A;color:#fff}
.late{color:#B00020;font-weight:700}.h{color:#555;font-size:12px}.tl td{min-width:140px}.mo{border:1.5px solid #0A0A0A;padding:4px 6px;margin:3px 0;font-size:12px}.toc a{display:block;padding:4px 0}
.con{border-top:2px solid #0A0A0A;margin-top:28px;padding-top:8px}.con:not(:target){display:none}.con:target~.toc{display:none}.back{font-size:13px}
@media print{.p{display:block!important;page-break-after:always}nav{display:none}.con{display:block!important}}`;
type ExecData = ReturnType<typeof execData>;
/** everything the executive export shows, computed once */
function execData(store: Store, opts: { horizonEnd?: string }) {
  const now = qNow();
  const s = store.get('strategy', 'main');
  const cards = store.list('cards');
  const map = new Map(cards.map(c => [c.id, c]));
  const caps = cards.filter(c => c.kind !== 'moment');
  const moments = cards.filter(c => c.kind === 'moment');
  const lanes = store.list('lanes').sort((a, b) => a.order - b.order);
  const cons = store.list('concepts').sort((a, b) => a.priority - b.priority);
  const open = store
    .list('decisions')
    .filter(decisionOpen)
    .map(d => ({ d, due: decisionDue(d, map), p: decisionPriority(d, map), late: decisionLate(d, map) }))
    .sort((a, b) => (a.due.q ? qIdx(a.due.q) : 999) - (b.due.q ? qIdx(b.due.q) : 999));
  const end = opts.horizonEnd || qAdd(now, 6);
  return { now, s, cards, map, caps, moments, lanes, cons, open, end, tq: qRange(now, end) };
}

function execSummary({ s, caps, moments, open, now }: ExecData) {
  const pct = caps.length
    ? Math.round((100 * caps.filter(c => s?.goals.some(g => g.id === c.goal)).length) / caps.length)
    : 0;
  const exec = `<h1>${esc(s?.vision || 'Executive overview')}</h1><div class="k"><div><b>${pct}%</b><span>of roadmap work serves a strategic goal</span></div><div><b>${moments.filter(m => qIdx(m.q) >= qIdx(now)).length}</b><span>upcoming marketable moments</span></div><div><b>${open.length}</b><span>open decisions</span></div><div><b>${open.filter(x => x.late).length}</b><span>late decisions</span></div></div>
    <table><thead><tr><th>Goal</th><th>Measure</th><th>Items</th><th>Done</th></tr></thead><tbody>${(s?.goals || [])
      .map(g => {
        const cs = caps.filter(c => c.goal === g.id);
        return `<tr><td><b>${esc(g.id)}</b> ${esc(g.title)}</td><td>${esc(g.measure)}${g.target ? ` · ${esc(g.target)}` : ''}</td><td>${cs.length}</td><td>${cs.filter(c => c.status === 'done').length}</td></tr>`;
      })
      .join('')}</tbody></table>
    <p class="h">Open the Timeline, Roadmap, Decisions and Concepts tabs above.</p>`;
  return exec;
}

/** marketable moments by surface (the first lane of the paired capability) and quarter */
function timelineSection({ lanes, moments, map, tq, end }: ExecData) {
  const surf = (m: Card) => {
    const p = m.pair?.type === 'card' ? map.get(m.pair.id) : undefined;
    return p?.lanes[0] || '';
  };
  const rows = lanes.filter(l => moments.some(m => surf(m) === l.id));
  const timeline = `<h2>Timeline of marketable moments</h2><div class="tw"><table class="tl"><thead><tr><th>Surface</th>${tq.map(q => `<th>${qLabel(q)}</th>`).join('')}<th>Later</th></tr></thead><tbody>${rows
    .concat(moments.some(m => !surf(m)) ? [{ id: '', name: 'Other' } as Lane] : [])
    .map(
      l =>
        `<tr><th>${esc(l.name)}</th>${tq
          .map(
            q =>
              `<td>${moments
                .filter(m => surf(m) === l.id && m.q === q)
                .map(
                  m =>
                    `<div class="mo"><b>◆ ${esc(m.title)}</b>${m.outcome ? `<div class="h">${esc(m.outcome)}</div>` : ''}</div>`,
                )
                .join('')}</td>`,
          )
          .join(
            '',
          )}<td class="h">${moments.some(m => surf(m) === l.id && qIdx(m.q) > qIdx(end)) ? 'in planning' : ''}</td></tr>`,
    )
    .join('')}</tbody></table></div>`;
  return timeline;
}

function roadmapSection({ lanes, caps }: ExecData) {
  const qs = [...new Set(caps.map(c => c.q))].sort((a, b) => qIdx(a) - qIdx(b));
  const road = `<h2>Roadmap</h2><div class="tw"><table><thead><tr><th>Lane</th>${qs.map(q => `<th>${qLabel(q)}</th>`).join('')}</tr></thead><tbody>${lanes
    .map(
      l =>
        `<tr><th>${esc(l.name)}</th>${qs
          .map(
            q =>
              `<td>${caps
                .filter(c => c.lanes[0] === l.id && c.q === q)
                .map(
                  c =>
                    `<div class="c ${c.status}">${esc(c.title)} <span class="h">${esc(STATUS.find(x => x.id === c.status)?.label)}</span></div>`,
                )
                .join('')}</td>`,
          )
          .join('')}</tr>`,
    )
    .join('')}</tbody></table></div>`;
  return road;
}

function decisionsSection({ cons, open }: ExecData) {
  const qrows = cons
    .flatMap(k =>
      k.questions.map(
        q =>
          `<tr><td>${esc(k.title)}</td><td>${esc(q.q)}</td><td>${esc(q.impact)}</td><td>${esc(q.decision) || '—'}</td><td>${q.state === 'answered' ? 'Answered' : 'Open'}</td></tr>`,
      ),
    )
    .join('');
  const dec = `<h2>Questions to decide</h2><table><thead><tr><th>Topic</th><th>Question</th><th>Impact</th><th>Decision</th><th>State</th></tr></thead><tbody>${qrows || '<tr><td colspan="5">None.</td></tr>'}</tbody></table>
    <h2>Open decisions</h2><table><thead><tr><th>Decision</th><th>Decision maker</th><th>Needed by</th><th>Priority</th><th>Status</th></tr></thead><tbody>${open.map(x => `<tr><td><b>${esc(x.d.title)}</b>${x.late ? '<div class="late">Late: it holds up delivery</div>' : ''}${x.d.consequence ? `<div class="h">If not decided: ${esc(x.d.consequence)}</div>` : ''}</td><td>${esc(x.d.maker) || '—'}</td><td>${x.due.q ? qLabel(x.due.q) + (x.due.fixed ? ' (fixed)' : '') : 'unscheduled'}</td><td>${x.p.level}</td><td>${esc(x.d.status)}</td></tr>`).join('') || '<tr><td colspan="5">None.</td></tr>'}</tbody></table>`;
  return dec;
}

function conceptSection(k: Concept, cards: Card[]) {
  return `<article class="con" id="c-${esc(k.id)}"><a class="back" href="#">← All concepts</a><h2>${esc(k.title)}</h2><p><b>${esc(k.summary.pill)}</b></p><p class="h">${esc(k.status)}</p>
    <h3>Problem</h3><p>${esc(k.summary.problem)}</p><h3>Goal</h3><p>${esc(k.summary.goal)}</p><h3>Value</h3><p>${esc(k.summary.value)}</p>
    ${k.kpis.length ? `<h3>Success measures</h3><table><tr><th>Measure</th><th>Baseline</th><th>Target</th></tr>${k.kpis.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.base)}</td><td>${esc(x.target) || '[to clarify]'}</td></tr>`).join('')}</table>` : ''}
    ${k.elements.length ? `<h3>Service elements</h3><ul>${k.elements.map(e => `<li><b>${esc(e.name)}</b> — ${esc(e.desc)}</li>`).join('')}</ul>` : ''}
    ${
      k.deliverables.length
        ? `<h3>Schedule</h3><table><tr><th>Deliverable</th><th>Period</th><th>Done when</th></tr>${k.deliverables
            .map(d => {
              const p = deliverablePeriod(cards, d.id, d.plannedQ);
              return `<tr><td>${esc(d.name)}</td><td>${p.from ? qLabel(p.from) + (p.to !== p.from ? ' – ' + qLabel(p.to!) : '') : '—'}</td><td>${esc(d.exit)}</td></tr>`;
            })
            .join('')}</table>`
        : ''
    }</article>`;
}

/** only Reviewed and Accepted concepts are shown to executives */
function conceptsSection({ cons, cards }: ExecData) {
  const shown = cons.filter(k => ['Reviewed', 'Accepted'].includes(k.status));
  const conHtml = (k: Concept) => conceptSection(k, cards);
  const conTab = `<h2>Concepts</h2><p class="h">Reviewed and Accepted concepts. Pick one to read it.</p>${shown.map(conHtml).join('')}<div class="toc">${shown.map(k => `<a href="#c-${esc(k.id)}">${esc(k.title)} — ${esc(k.status)}</a>`).join('') || 'None.'}</div>`;
  return conTab;
}

/** one HTML file, no JavaScript: radio buttons switch the tabs */
function executivePage(tabs: [string, string, string][]) {
  const tabcss =
    tabs
      .map(
        ([id]) =>
          `#t-${id}:checked~nav label[for=t-${id}]{border-bottom-color:#0A0A0A}#t-${id}:checked~#p-${id}{display:block}`,
      )
      .join('') +
    '.con:target{display:block}body:has(.con:target) .p{display:none}body:has(.con:target) #p-cn{display:block}';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Executive overview</title><style>${CSS.replace('TABCSS', tabcss)}</style></head><body><div class="w">
<div class="top"><span><b>Vantage</b> · executive overview · read-only</span><span>${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
${tabs.map(([id], i) => `<input type="radio" name="t" id="t-${id}"${i ? '' : ' checked'}>`).join('')}<nav>${tabs.map(([id, l]) => `<label for="t-${id}">${l}</label>`).join('')}</nav>
${tabs.map(([id, , h]) => `<section class="p" id="p-${id}">${h}</section>`).join('')}</div></body></html>`;
}

export function executiveHtml(store: Store, opts: { horizonEnd?: string } = {}): string {
  const d = execData(store, opts);
  return executivePage([
    ['ex', 'Executive summary', execSummary(d)],
    ['tl', 'Timeline', timelineSection(d)],
    ['rd', 'Roadmap', roadmapSection(d)],
    ['dc', 'Decisions', decisionsSection(d)],
    ['cn', 'Concepts', conceptsSection(d)],
  ]);
}

const DRAFT = '<span class="draft">Draft — not reviewed</span>';
const ul = (xs: string[]) => (xs.length ? `<ul>${xs.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '');
type ConceptEnv = { cards: Card[]; exts: ExtDep[]; ds: DesignSystem | undefined; s: Strategy | undefined };

function conceptHeader(k: Concept, mine: Card[], s: Strategy | undefined) {
  const goals = [...new Set(mine.map(c => c.goal).filter(Boolean))]
    .map(g => s?.goals.find(x => x.id === g))
    .filter((g): g is Goal => !!g);
  const serves = goals.length
    ? `<p class="h">Serves ${goals.map(g => `${esc(g.id)} ${esc(g.title)}`).join(' · ')}</p>`
    : '';
  return `<header><span class="st">${esc(k.status)}</span><h2>${esc(k.title)}</h2><p class="pill">${esc(k.summary.pill)}</p>${serves}</header>`;
}
const summaryGrid = (k: Concept) =>
  `<div class="g2"><section><h3>Problem</h3><p>${esc(k.summary.problem) || '—'}</p></section><section><h3>Goal</h3><p>${esc(k.summary.goal) || '—'}</p></section><section><h3>Why now</h3><p>${esc(k.summary.why) || '—'}</p></section><section><h3>Value</h3><p>${esc(k.summary.value) || '—'}</p></section></div>`;
const kpiTable = (k: Concept) =>
  k.kpis.length
    ? `<h3>Success measures</h3><table><tr><th>Measure</th><th>What it shows</th><th>Baseline</th><th>Target</th></tr>${k.kpis.map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.what)}</td><td>${esc(x.base)}</td><td>${esc(x.target)}</td></tr>`).join('')}</table>`
    : '';
const visionFlow = (k: Concept) =>
  (k.vision ? `<h3>Vision</h3><p>${esc(k.vision)}</p>` : '') +
  (k.flow.length ? `<h3>How it works</h3><ol>${k.flow.map(f => `<li>${esc(f)}</li>`).join('')}</ol>` : '');
function elementList(k: Concept, ds: DesignSystem | undefined) {
  if (!k.elements.length) return '';
  const el = (e: Concept['elements'][number]) => {
    const ms = (k.mockups || []).filter(m => m.target.id === e.id);
    return `<section class="el"><h4>${esc(e.name)}</h4><p>${esc(e.desc)}</p>${ms.map(m => `${m.ai ? DRAFT : ''}${mockupHtml(m, ds)}`).join('')}</section>`;
  };
  return `<h3>Service elements</h3>${k.elements.map(el).join('')}`;
}
function scheduleTable(k: Concept, cards: Card[]) {
  if (!k.deliverables.length) return '';
  const row = (d: Concept['deliverables'][number]) => {
    const p = deliverablePeriod(cards, d.id, d.plannedQ);
    const period = p.from ? qLabel(p.from) + (p.to && p.to !== p.from ? ' – ' + qLabel(p.to) : '') : '—';
    return `<tr><td>${esc(d.name)}</td><td>${period}</td><td>${esc(d.exit)}</td></tr>`;
  };
  return `<h3>Schedule</h3><table><tr><th>Deliverable</th><th>Period</th><th>Done when</th></tr>${k.deliverables.map(row).join('')}</table>`;
}
const itemTable = (mine: Card[]) =>
  mine.length
    ? `<h3>Roadmap items</h3><table><tr><th>Item</th><th>Quarter</th><th>Status</th></tr>${mine
        .sort((a, b) => qIdx(a.q) - qIdx(b.q))
        .map(
          c =>
            `<tr><td>${esc(c.title)}</td><td>${qLabel(c.q)}</td><td>${esc(STATUS.find(x => x.id === c.status)?.label || c.status)}</td></tr>`,
        )
        .join('')}</table>`
    : '';
function externalTable(k: Concept, xs: ExtDep[]) {
  if (!xs.length && !k.external.length) return '';
  const row = (x: ExtDep) =>
    `<tr><td>${esc(x.org)}</td><td>${esc(x.name)}</td><td>${esc(x.due)}</td><td>${esc(x.exposure || '—')}${x.exposureWhy ? ` — ${esc(x.exposureWhy)}` : ''}</td></tr>`;
  const table = xs.length
    ? `<table><tr><th>Organisation</th><th>Dependency</th><th>Expected</th><th>Exposure</th></tr>${xs.map(row).join('')}</table>`
    : '';
  return `<h3>External dependencies</h3>${table}${ul(k.external)}`;
}
const legalText = (k: Concept) =>
  k.legal.state || k.legal.notes
    ? `<h3>Legal readiness</h3><p>${esc(k.legal.state || 'not rated')}${k.legal.notes ? ` — ${esc(k.legal.notes)}` : ''}</p>`
    : '';
const questionTable = (k: Concept) =>
  k.questions.length
    ? `<h3>Questions</h3><table><tr><th>Question</th><th>Impact</th><th>Decision</th></tr>${k.questions.map(q => `<tr><td>${esc(q.q)}</td><td>${esc(q.impact)}</td><td>${q.state === 'answered' ? esc(q.decision) : '<i>open</i>'}</td></tr>`).join('')}</table>`
    : '';
function onePagerBlock(k: Concept) {
  const op = k.onepager;
  if (!op) return '';
  const stats = op.stats.map(x => `<div class="stat"><b>${esc(x.v)}</b><span>${esc(x.k)}</span></div>`).join('');
  const boxes = op.boxes.map((b, i) => `<section><h4>${i + 1}. ${esc(b.h)}</h4>${ul(b.items)}</section>`).join('');
  return `<h3>One-pager ${op.ai ? DRAFT : ''}</h3><div class="op">${stats}</div><div class="boxes">${boxes}</div>`;
}
/** one concept as a read-only article */
function conceptArticle(k: Concept, { cards, exts, ds, s }: ConceptEnv) {
  const mine = cards.filter(c => c.concepts.includes(k.id) && c.kind !== 'moment');
  const xs = exts.filter(x => x.concepts.includes(k.id) || extItems(x, cards).some(c => c.concepts.includes(k.id)));
  const parts = [
    summaryGrid(k),
    kpiTable(k),
    visionFlow(k),
    elementList(k, ds),
    k.notDoing?.length ? `<h3>What we do not do</h3>${ul(k.notDoing)}` : '',
    scheduleTable(k, cards),
    itemTable(mine),
    externalTable(k, xs),
    legalText(k),
    questionTable(k),
  ];
  return `<article class="con" id="c-${esc(k.id)}">${conceptHeader(k, mine, s)}\n    ${parts.join('\n    ')}\n    ${onePagerBlock(k)}</article>`;
}

/** concept export: one or more concepts as a single read-only HTML page (no JavaScript), printable; for sponsors and partners */
export function conceptHtml(store: Store, ids: string[]): string {
  const all = store
    .list('concepts')

    .sort((a, b) => a.priority - b.priority);
  const list = ids.length ? all.filter(k => ids.includes(k.id)) : all;
  const cards = store.list('cards');
  const exts = store.list('extdeps');
  const ds = designSystem(store);
  const s = store.get('strategy', 'main');
  const one = (k: Concept) => conceptArticle(k, { cards, exts, ds, s });
  const css = `body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:#0A0A0A;background:#fff}.w{max-width:960px;margin:0 auto;padding:24px 16px 64px}.top{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;border-bottom:2px solid #0A0A0A;padding-bottom:10px;font-size:13px}
  h1{font-size:30px;margin:24px 0 8px}h2{font-size:28px;margin:4px 0}h3{font-size:16px;margin:24px 0 6px;border-top:1px solid #ddd;padding-top:12px}h4{margin:8px 0 4px}.h{color:#555;font-size:13px}.pill{font-weight:600;font-size:17px}.st{font-size:12px;font-weight:700;border:1.5px solid #0A0A0A;padding:1px 6px}
  .con{border-top:3px solid #0A0A0A;margin-top:40px;padding-top:12px;break-before:page}.g2{display:grid;grid-template-columns:1fr 1fr;gap:0 24px}table{border-collapse:collapse;width:100%;font-size:14px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}
  .toc a{display:block;color:inherit;padding:4px 0}.draft{font-size:11px;font-weight:700;border:1.5px dashed #FF2E88;padding:1px 6px}.op{display:flex;gap:24px;flex-wrap:wrap}.stat b{display:block;font-size:24px}.stat span{font-size:12px;color:#555}.boxes{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.boxes section{border:1.5px solid #0A0A0A;padding:8px}
  @media(max-width:700px){.g2,.boxes{grid-template-columns:1fr}}@media print{.toc{display:none}}${MOCK_CSS}`;
  const title = list.length === 1 ? list[0].title : 'Service concepts';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${css}</style></head><body><div class="w">
<div class="top"><span><b>Vantage</b> · ${list.length === 1 ? 'service concept' : `${list.length} service concepts`} · read-only</span><span>${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span></div>
${list.length > 1 ? `<h1>${esc(title)}</h1><nav class="toc">${list.map(k => `<a href="#c-${esc(k.id)}">${esc(k.title)} — ${esc(k.status)}</a>`).join('')}</nav>` : ''}${list.map(one).join('') || '<p>No concept selected.</p>'}</div></body></html>`;
}
