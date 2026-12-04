import type {
  Card,
  Concept,
  DesignSystem,
  ExtDep,
  MockBlock,
  MockScreen,
  Mockup,
  OnePager,
  Strategy,
} from './types.js';
import { extItems } from './rules.js';
import { deliverablePeriod } from './rules.js';
import { isQ, qLabel } from './quarters.js';
/** Rule-based drafts that work without AI: a one-pager from the concept's own fields and a screen sketch from a name and description. */
export const OP_BOXES = [
  'What it gives',
  'How it works',
  'What it is made of',
  'What and who it needs',
  'Delivery: first release and extensions',
  'Validation',
];
const TBC = '[to clarify]';
const four = (a: (string | undefined)[]) => {
  const r = a
    .map(x => String(x || '').trim())
    .filter(Boolean)
    .slice(0, 4);
  return r.length ? r : [TBC];
};
export function onePagerRules(
  k: Concept,
  cards: Card[],
  boxes: string[] = OP_BOXES,
  at = new Date().toISOString(),
): OnePager {
  const mine = cards.filter(c => c.concepts.includes(k.id) && c.kind !== 'moment');
  const deliv = k.deliverables.map(d => {
    const p = deliverablePeriod(cards, d.id, d.plannedQ);
    return `${d.name}${p.from ? ` (${qLabel(p.from)}${p.to && p.to !== p.from ? ` – ${qLabel(p.to)}` : ''})` : ''}`;
  });
  const bodies = [
    four([k.summary.value, k.summary.goal, k.summary.why]),
    four(k.flow),
    four(k.elements.map(e => (e.desc ? `${e.name} — ${e.desc}` : e.name))),
    four([...k.external, ...k.questions.filter(q => q.state === 'open').map(q => `Open question: ${q.q}`)]),
    four(deliv),
    four(k.kpis.map(x => `${x.name}${x.target ? `: ${x.target}` : ''}`)),
  ];
  const stats = k.kpis
    .filter(x => x.target)
    .slice(0, 4)
    .map(x => ({ k: x.name, v: x.target, src: 'concept KPIs' }));
  return {
    title: k.title,
    meta: `${k.status} · ${mine.length} roadmap items`,
    stats: stats.length
      ? stats
      : [
          { k: 'Roadmap items', v: String(mine.length) },
          { k: 'Deliverables', v: String(k.deliverables.length) },
        ],
    boxes: boxes.slice(0, 6).map((h, i) => ({ h, items: bodies[i] || [TBC] })),
    engine: 'rules',
    ai: false,
    at,
  };
}
const TYPES: MockBlock['t'][] = ['title', 'text', 'button', 'input', 'list', 'card', 'tabs', 'notice', 'image'];
/** keeps only valid blocks and caps sizes, so an AI answer can never break the drawing */
export function cleanScreens(v: unknown): MockScreen[] {
  if (!Array.isArray(v)) return [];
  return v
    .slice(0, 4)
    .map(s => {
      const o = s as Record<string, unknown>;
      return {
        title: String(o.title || 'Screen').slice(0, 60),
        blocks: (Array.isArray(o.blocks) ? o.blocks : []).slice(0, 14).map(b => {
          const x = b as Record<string, unknown>;
          const t = TYPES.includes(x.t as MockBlock['t']) ? (x.t as MockBlock['t']) : 'text';
          return {
            t,
            text: x.text == null ? undefined : String(x.text).slice(0, 160),
            items: Array.isArray(x.items) ? x.items.slice(0, 8).map(i => String(i).slice(0, 80)) : undefined,
          };
        }),
      };
    })
    .filter(s => s.blocks.length);
}
/** a neutral three-screen flow: entry, main task, result */
export function mockupRules(name: string, desc: string): MockScreen[] {
  const d = desc.trim() || `What the user can do with ${name.toLowerCase()}.`;
  return [
    {
      title: name,
      blocks: [
        { t: 'title', text: name },
        { t: 'text', text: d.slice(0, 140) },
        { t: 'image' },
        { t: 'button', text: 'Start' },
      ],
    },
    {
      title: 'Details',
      blocks: [
        { t: 'title', text: 'Your details' },
        { t: 'input', text: 'Field 1' },
        { t: 'input', text: 'Field 2' },
        { t: 'notice', text: 'Why we ask: [to clarify]' },
        { t: 'button', text: 'Continue' },
      ],
    },
    {
      title: 'Done',
      blocks: [
        { t: 'title', text: 'Done' },
        { t: 'card', text: `${name} is ready`, items: ['Summary line', 'Next step'] },
        { t: 'button', text: 'Back to home' },
      ],
    },
  ];
}

const opt = (cond: unknown, text: string) => (cond ? text : '');
/** a Markdown section; lines starting with "## " become sub-headings */
const mdList = (t: string, xs: string[], bullet = '- ') =>
  xs.length
    ? `\n## ${t}\n${xs.map(x => (/^##\s/.test(x) ? `\n### ${x.replace(/^##\s*/, '')}` : `${bullet}${x}`)).join('\n')}\n`
    : '';

function whyLine(c: Card, strategy: Strategy | undefined) {
  const g = strategy?.goals.find(x => x.id === c.goal);
  if (g)
    return `Serves strategic goal ${g.id} “${g.title}”: ${g.outcome} (measure: ${g.measure}${opt(g.target, `, target ${g.target}`)}).`;
  return c.exception ? `Off strategy by decision: ${c.exception.reason}` : 'Not linked to a strategic goal.';
}
const prereqLines = (c: Card, cards: Card[]) =>
  c.prereqs
    .map(id => cards.find(x => x.id === id))
    .filter((x): x is Card => !!x)
    .map(x => `${x.title} (${qLabel(x.q)}, ${x.status})`);
const externalLines = (c: Card, cards: Card[], exts: ExtDep[]) =>
  exts
    .filter(x => extItems(x, cards).some(y => y.id === c.id))
    .map(
      x =>
        `${x.org}: ${x.name}${opt(x.due, ` — expected ${isQ(x.due) ? qLabel(x.due) : x.due}`)}${opt(x.exposure, ` — exposure ${x.exposure}`)}`,
    );

/** a self-contained Markdown brief for a coding agent: why, scope, acceptance checklist, dependencies and the guardrails */
export function agentSpec(
  c: Card,
  cards: Card[],
  strategy: Strategy | undefined,
  exts: ExtDep[],
  conceptTitle = '',
): string {
  const ac = c.spec.ac.length
    ? mdList('Acceptance criteria', c.spec.ac, '- [ ] ')
    : '\n## Acceptance criteria\n- [ ] [to clarify]\n';
  const parts = [
    `# ${c.title}`,
    '',
    `Planned: ${qLabel(c.q)} · status: ${c.status}${opt(conceptTitle, ` · concept: ${conceptTitle}`)}`,
    '',
    `## Why this exists`,
    whyLine(c, strategy),
    opt(c.spec.goal, `\nGoal: ${c.spec.goal}`),
    opt(c.spec.why, `\n${c.spec.why}`),
    opt(c.spec.who, `\nFor: ${c.spec.who}`),
    mdList('Scope', c.spec.scope),
    mdList('Out of scope / to clarify', c.spec.out),
    ac,
    mdList('Success criteria', c.spec.success),
    mdList('Depends on', prereqLines(c, cards)),
    mdList('External dependencies', externalLines(c, cards, exts)),
    opt(c.legal.state, `\n## Legal readiness\n${c.legal.state}${opt(c.legal.tasks, ` — ${c.legal.tasks}`)}\n`),
    mdList('Principles to respect', strategy?.principles || []),
    mdList('Not our goals — do not build', strategy?.nonGoals || []),
    opt(c.ai?.length, `\n> Note: ${c.ai?.length} field(s) were drafted by AI and are not reviewed yet.\n`),
  ];
  return (
    parts
      .filter(x => x !== '')
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim() + '\n'
  );
}

export const MOCK_CSS = `.mk{display:flex;gap:14px;flex-wrap:wrap;margin:10px 0 24px}.mkscr{position:relative;margin:0 0 22px;background:var(--mk-bg);color:var(--mk-fg);border:2px solid #111;display:flex;flex-direction:column;font-size:12px}
.mk-mobile .mkscr{width:200px;min-height:380px;border-radius:22px;padding:22px 12px 10px}.mk-web .mkscr{width:min(420px,100%);min-height:260px}.mkbody{display:flex;flex-direction:column;gap:8px;flex:1}.mk-web .mkbody{padding:12px}
.mkscr h5{margin:0;font-size:15px}.mkscr p{margin:0}.mkbtn{display:block;text-align:center;background:var(--mk-pri);color:var(--mk-bg);padding:8px;border-radius:var(--mk-rad);font-weight:700}.mkin{display:block;border:1px solid var(--mk-line);padding:7px;border-radius:var(--mk-rad);color:var(--mk-mut)}
.mklist{margin:0;padding:0;list-style:none}.mklist li{border-bottom:1px solid var(--mk-line);padding:6px 0}.mkcard{background:var(--mk-surf);padding:8px;border-radius:var(--mk-rad);display:grid;gap:3px}.mktabs{display:flex;gap:4px}.mktabs span{flex:1;text-align:center;border-bottom:2px solid var(--mk-line);padding:4px}.mktabs .on{border-color:var(--mk-pri);font-weight:700}
.mknote{border-left:3px solid var(--mk-pri);padding:4px 8px;color:var(--mk-mut)}.mkimg{height:70px;background:repeating-linear-gradient(45deg,var(--mk-line) 0 1px,transparent 1px 10px);border:1px solid var(--mk-line);border-radius:var(--mk-rad)}
.mknav{display:flex;justify-content:space-around;border-top:1px solid var(--mk-line);padding-top:6px;margin-top:8px;font-size:10px;color:var(--mk-mut)}.mkmenu{display:flex;gap:12px;border-bottom:1px solid var(--mk-line);padding:8px 12px;font-size:11px;background:var(--mk-surf)}
.mkstamp{position:absolute;top:6px;right:10px;font-size:9px;font-weight:800;letter-spacing:.08em;color:var(--mk-mut)}.mkscr figcaption{position:absolute;bottom:-20px;left:0;font-size:11px;color:#666}`;
const h = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
type DsTokens = Pick<DesignSystem, 'colors' | 'radius' | 'font' | 'nav' | 'menu'>;
const safeToken = (v: string | undefined, d: string) => (v && /^[#a-z0-9(),.%\s-]{1,40}$/i.test(v) ? v : d);
/** CSS variables of a mockup; only token values that cannot break out of the style attribute are used */
function mockStyle(ds: DsTokens | undefined) {
  const c = ds?.colors || {};
  const radius = /^\d{1,2}$/.test(ds?.radius || '') ? ds!.radius : 4;
  const font = ds?.font && /^[\w\s,"'-]{1,80}$/.test(ds.font) ? `;font-family:${h(ds.font)}` : '';
  return `--mk-pri:${safeToken(c.primary, '#111')};--mk-bg:${safeToken(c.background, '#fff')};--mk-fg:${safeToken(c.text, '#111')};--mk-mut:${safeToken(c.muted, '#666')};--mk-line:${safeToken(c.line, '#bbb')};--mk-surf:${safeToken(c.surface, '#f3f3f3')};--mk-rad:${radius}px${font}`;
}
const items = (b: MockBlock, f: (x: string, i: number) => string) => (b.items || []).map(f).join('');
const BLOCKS: Record<MockBlock['t'], (b: MockBlock) => string> = {
  title: b => `<h5>${h(b.text)}</h5>`,
  text: b => `<p>${h(b.text)}</p>`,
  button: b => `<span class="mkbtn">${h(b.text || 'Continue')}</span>`,
  input: b => `<span class="mkin">${h(b.text || 'Field')}</span>`,
  list: b => `<ul class="mklist">${items(b, x => `<li>${h(x)}</li>`)}</ul>`,
  card: b => `<div class="mkcard"><b>${h(b.text)}</b>${items(b, x => `<div>${h(x)}</div>`)}</div>`,
  tabs: b => `<div class="mktabs">${items(b, (x, i) => `<span${i ? '' : ' class="on"'}>${h(x)}</span>`)}</div>`,
  notice: b => `<p class="mknote">${h(b.text)}</p>`,
  image: () => '<div class="mkimg"></div>',
};
const navBar = (cls: string, names: string[]) =>
  `<div class="${cls}">${names.map(n => `<span>${h(n)}</span>`).join('')}</div>`;

/** static HTML of a mockup (no script), for exports; colours come from the design system in colour mode */
export function mockupHtml(m: Pick<Mockup, 'screens' | 'platform' | 'color'>, ds?: DsTokens): string {
  const web = m.platform === 'web';
  const nav = (web ? ds?.menu : ds?.nav) || [];
  const screen = (s: MockScreen, i: number) =>
    `<figure class="mkscr"><span class="mkstamp">MOCKUP</span>${web ? navBar('mkmenu', nav.length ? nav : ['Home', 'Help']) : ''}<div class="mkbody">${s.blocks.map(b => (BLOCKS[b.t] || BLOCKS.text)(b)).join('')}</div>${!web && nav.length ? navBar('mknav', nav.slice(0, 5)) : ''}<figcaption>${i + 1}. ${h(s.title)}</figcaption></figure>`;
  return `<div class="mk mk-${web ? 'web' : 'mobile'}" style="${mockStyle(m.color ? ds : undefined)}">${m.screens.map(screen).join('')}</div>`;
}
