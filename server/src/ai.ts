import type {
  Card,
  Concept,
  Decision,
  DesignSystem,
  ExtDep,
  Feedback,
  Goal,
  OnePagerTemplate,
  Skill,
  Strategy,
} from '@vantage/shared';
import {
  OP_BOXES,
  decisionDue,
  decisionItems,
  extConflict,
  extItems,
  mockupRules,
  onePagerRules,
  qAdd,
  qIdx,
  qLabel,
  qNow,
  type AiTask,
} from '@vantage/shared';
import type { Store } from './store.js';
import { WriteError } from './store.js';

/** AI runs only on the server: the key never reaches the browser. Every call gets the strategy, the team's skill for the task
 *  and the open feedback on that skill, and the same guardrails: propose, never decide; no invented numbers; facts, inferences
 *  and assumptions kept apart. Providers: anthropic, openai (any OpenAI-compatible endpoint), mock (deterministic, for tests and demos). */
/** script: with the mock provider, fixed replies per task ("field", "improve:legal" …); an array is replayed in turn. For demos. */
export interface AiCfg {
  provider: 'anthropic' | 'openai' | 'mock' | 'off';
  key: string;
  model: string;
  baseUrl: string;
  script?: Record<string, unknown>;
}
export const DEFAULT_SKILLS: Record<AiTask, { title: string; where: string; text: string; examples: string[] }> = {
  capability_writer: {
    title: 'Capability writer',
    where: 'Capability details → ✦ Capability writer',
    text: 'Write the goal in one or two sentences a sponsor would sign. “Why” gives user and business value. Acceptance criteria are testable statements that name the user role; group them with “## Heading” lines when there are many. Success criteria are measurable after release. Put open points under out of scope / to clarify. Use the INVEST checklist.',
    examples: ['AC: “A driver of a compatible car starts charging within 10 seconds of plugging in.”'],
  },
  splitter: {
    title: 'Splitter',
    where: 'Capability details → ✦ Split',
    text: 'Split into 2–4 vertical slices; each delivers user value on its own and can ship in one quarter. Do not split by technical layer. Keep the scope items; every item lands in exactly one part.',
    examples: [],
  },
  legal: {
    title: 'Legal assessment',
    where: 'Capability details → ✦ Legal assessment',
    text: 'List what the item needs legally (data processing, consent, contracts, regulation) and what is still open. Suggest red or yellow with a reason; never green — only a person can set green.',
    examples: [],
  },
  decision_prep: {
    title: 'Decision preparation',
    where: 'Decision → ✦ Prepare',
    text: 'Give the context in 3–5 sentences, the decision situation in one, and 2–3 real options with arguments for and against. Name what each option means for the roadmap. Do not recommend.',
    examples: [],
  },
  decision_update: {
    title: 'Roadmap update after a decision',
    where: 'Decision → Record decision → ✦ Propose roadmap updates',
    text: 'Propose only what follows from the decision. Change card content only where the decision touches it, giving the full new value. Move an item only if the decision makes the original quarter impossible. One sentence of reasoning per change.',
    examples: [],
  },
  pi_scope: {
    title: 'PI Input Scope',
    where: 'Roadmap → PI Input Scope',
    text: 'One objective per business outcome; name 2–6 words; Solution context is a SMART goal in 2–4 sentences, first person plural: value → what we deliver in this PI → why it matters. Key results are checkable with a measure in brackets; without a proven target write X. Count only what is planned for this PI.',
    examples: ['KR: “Fleets onboard without help (≥ 20 fleets).”'],
  },
  moments: {
    title: 'Marketable moment refresh',
    where: 'Admin → Marketable moment refresh',
    text: 'Propose moments a customer would notice and that marketing could announce: what changes for them, in one sentence. Only for future capabilities that have no moment yet. At most 12.',
    examples: [],
  },
  dependencies: {
    title: 'Dependency finder',
    where: 'Dependencies → ✦ Find dependencies',
    text: 'Propose links between concepts only with evidence from their content (shared systems, data, prerequisites). Give the evidence and a confidence. Do not repeat existing links.',
    examples: [],
  },
  exposure: {
    title: 'Exposure proposal',
    where: 'External dependency → ✦ Propose exposure',
    text: 'Judge exposure by criticality (does it block a launch moment?), timing (does it arrive before the affected item starts?), replaceability (is there a workaround?) and consequence (delay, smaller scope, legal risk) — not by the number of links. Give one sentence per criterion that applies.',
    examples: [],
  },
  mockup: {
    title: 'Mockup generator',
    where: 'Concept → Proposed solution → ✦ Mockup',
    text: 'Sketch 2–4 screens of the main flow. Follow the attached design system when there is one; otherwise use common patterns. Short, concrete labels in the user’s words; one primary button per screen. No real personal data.',
    examples: [],
  },
  one_pager: {
    title: 'One-pager',
    where: 'Concept → One-pager → ✦ Generate',
    text: 'One page for a sponsor; plain language; 2–4 short bullets per box. Every number comes from the concept with its source, otherwise [to clarify].',
    examples: [],
  },
  concept_from_text: {
    title: 'Concept from a text',
    where: 'Concepts → ✦ New concept from a text',
    text: 'Fill only what the text says; leave the rest empty. Keep the author’s terms. Put open points under questions.',
    examples: [],
  },
  derive: {
    title: 'Capabilities from a goal',
    where: 'Strategy → goal → ✦ Derive capabilities',
    text: 'Propose 2–5 capabilities that move the goal’s measure. Each delivers user value on its own; say how it contributes. Do not repeat items that already serve the goal.',
    examples: [],
  },
  field: {
    title: 'Field change',
    where: '✦ Change on a field',
    text: 'Rewrite only the field asked for, following the instruction. Keep facts that are in the input; do not add new ones.',
    examples: [],
  },
};
const GUARD = `Rules: you propose, people decide. Do not invent numbers, dates, names or facts that are not in the input; write [to clarify] instead. Keep facts, inferences and assumptions apart. Plain English. Reply with JSON only.`;
export function ensureSkills(store: Store) {
  (Object.keys(DEFAULT_SKILLS) as AiTask[]).forEach(t => {
    if (!store.get('skills', t))
      store.create('skills', { ...DEFAULT_SKILLS[t], feedback: [] }, 'system', 'Default skill', t);
  });
}
const brief = (store: Store) => {
  const s = store.get('strategy', 'main') as unknown as Strategy | undefined;
  if (!s) return 'No strategy recorded.';
  return `Vision: ${s.vision}\nGoals:\n${s.goals.map((g: Goal) => `- ${g.id} ${g.title}: ${g.outcome} (measure: ${g.measure})`).join('\n')}\nPrinciples: ${s.principles.join('; ')}\nNot our goals: ${s.nonGoals.join('; ')}`;
};
const guide = (store: Store, t: AiTask) => {
  const k = store.get('skills', t) as unknown as Skill | undefined;
  if (!k) return '';
  const fb = (k.feedback || []).filter((f: Feedback) => !f.applied).slice(-8);
  return `Team guideline for this task (follow it first):\n${k.text}${k.examples.length ? `\nGood examples:\n${k.examples.map(e => `- ${e}`).join('\n')}` : ''}${fb.length ? `\nFeedback on earlier answers — do not repeat these problems:\n${fb.map(f => `- ${f.reasons.join(', ')}${f.note ? ': ' + f.note : ''}`).join('\n')}` : ''}`;
};
const cardCtx = (c: Card) => ({
  id: c.id,
  title: c.title,
  quarter: c.q,
  status: c.status,
  goal: c.goal,
  spec: c.spec,
  legal: c.legal,
  prerequisites: c.prereqs,
});
const cards = (store: Store) => new Map(store.list('cards').map(c => [c.id, c as unknown as Card]));

export async function callModel(cfg: AiCfg, system: string, user: string): Promise<string> {
  if (cfg.provider === 'off' || (!cfg.key && cfg.provider !== 'mock'))
    throw new WriteError(503, 'AI is not configured on the server (AI_PROVIDER, AI_API_KEY).');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 120000);
  try {
    if (cfg.provider === 'anthropic') {
      const r = await fetch(`${cfg.baseUrl || 'https://api.anthropic.com'}/v1/messages`, {
        method: 'POST',
        signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model: cfg.model,
          max_tokens: 4000,
          system,
          messages: [{ role: 'user', content: user }],
        }),
      });
      const j = (await r.json()) as { content?: { type: string; text: string }[]; error?: { message: string } };
      if (!r.ok) throw new WriteError(502, `AI provider: ${j.error?.message || r.status}`);
      return (j.content || [])
        .filter(x => x.type === 'text')
        .map(x => x.text)
        .join('');
    }
    const r = await fetch(`${cfg.baseUrl || 'https://api.openai.com/v1'}/chat/completions`, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify({
        model: cfg.model,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
      }),
    });
    const j = (await r.json()) as { choices?: { message: { content: string } }[]; error?: { message: string } };
    if (!r.ok) throw new WriteError(502, `AI provider: ${j.error?.message || r.status}`);
    return j.choices?.[0]?.message.content || '';
  } catch (e) {
    if (e instanceof WriteError) throw e;
    throw new WriteError(502, `AI provider unreachable: ${(e as Error).message}`);
  } finally {
    clearTimeout(t);
  }
}
export const parseJson = (s: string): Record<string, unknown> => {
  const a = s.indexOf('{'),
    b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new WriteError(502, 'The AI gave no JSON answer.');
  try {
    return JSON.parse(s.slice(a, b + 1));
  } catch {
    throw new WriteError(502, 'The AI answer was not valid JSON.');
  }
};

/** builds the prompt for a task from the stored data (never from text the browser sends, except the person's instruction) */
export function buildTask(
  store: Store,
  t: AiTask,
  p: Record<string, string>,
): { user: string; mockOf: () => Record<string, unknown> } {
  const get = <T>(col: 'cards' | 'decisions' | 'concepts', id: string) => {
    const r = store.get(col, id);
    if (!r) throw new WriteError(404, `${col.slice(0, -1)} not found`);
    return r as unknown as T;
  };
  const head = `${GUARD}\n\nStrategy:\n${brief(store)}\n\n${guide(store, t)}\n\n`;
  const instr = p.instruction ? `\nInstruction from the person: ${p.instruction.slice(0, 2000)}` : '';
  const stratCheck = `"strategy_check": {"aligned": true|false, "goal": "G1"|null, "note": string}`;
  switch (t) {
    case 'capability_writer': {
      const c = get<Card>('cards', p.cardId);
      return {
        user: `${head}Task: write the capability specification.${instr}\nCapability (JSON): ${JSON.stringify(cardCtx(c))}\nReply: {"fields": {"goal": string, "why": string, "who": string, "scope": [string], "ac": [string], "success": [string], "out": [string]}, ${stratCheck}}`,
        mockOf: () => ({
          fields: {
            goal: `Deliver “${c.title}” so that the user can complete the task without help.`,
            why: 'It removes a manual step and supports the linked strategic goal.',
            who: 'Primary: drivers. Secondary: support team.',
            scope: c.spec.scope.length ? c.spec.scope : ['Main flow', 'Error states'],
            ac: [
              '## Main flow',
              `A user can complete “${c.title}” end to end`,
              'An error is explained with a next step',
            ],
            success: ['[to clarify] measurable target'],
            out: ['Edge cases to clarify with the team'],
          },
          strategy_check: {
            aligned: !!c.goal,
            goal: c.goal || null,
            note: c.goal ? 'Serves the linked goal.' : 'No strategic goal is linked.',
          },
        }),
      };
    }
    case 'field': {
      const c = get<Card>('cards', p.cardId);
      return {
        user: `${head}Task: rewrite the field “${p.field}”.${instr}\nCapability (JSON): ${JSON.stringify(cardCtx(c))}\nReply: {"value": string or [string] (same type as now)}`,
        mockOf: () => {
          const cur = p.field.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], c);
          return { value: Array.isArray(cur) ? [...cur, 'Added by the AI'] : `${cur || ''} (rewritten)`.trim() };
        },
      };
    }
    case 'splitter': {
      const c = get<Card>('cards', p.cardId);
      return {
        user: `${head}Task: split this capability.${instr}\nCapability (JSON): ${JSON.stringify(cardCtx(c))}\nReply: {"parts": [{"title": string, "why": string, "scope": [string]}]}`,
        mockOf: () => ({
          parts: [
            {
              title: `${c.title} — first slice`,
              why: 'Smallest part with user value.',
              scope: c.spec.scope.slice(0, Math.ceil(c.spec.scope.length / 2)),
            },
            {
              title: `${c.title} — extension`,
              why: 'Builds on the first slice.',
              scope: c.spec.scope.slice(Math.ceil(c.spec.scope.length / 2)),
            },
          ],
        }),
      };
    }
    case 'legal': {
      const c = get<Card>('cards', p.cardId);
      return {
        user: `${head}Task: assess legal readiness.${instr}\nCapability (JSON): ${JSON.stringify(cardCtx(c))}\nReply: {"suggested": "red"|"yellow"|null, "why": string, "gaps": [string], "questions": [string]}`,
        mockOf: () => ({
          suggested: 'yellow',
          why: 'Personal data is processed; the legal basis is not documented.',
          gaps: ['Data processing agreement'],
          questions: ['Who is the controller of the session data?'],
        }),
      };
    }
    case 'decision_prep': {
      const d = get<Decision>('decisions', p.decisionId);
      const cs = cards(store);
      return {
        user: `${head}Task: prepare this decision.${instr}\nDecision (JSON): ${JSON.stringify({ title: d.title, subject: d.subject, proposal: d.proposal, consequence: d.consequence, affected: decisionItems(d, cs).map(cardCtx), needed_by: decisionDue(d, cs).q })}\nReply: {"context": string, "situation": string, "options": [{"text": string, "pro": string, "con": string}]}`,
        mockOf: () => ({
          context: `The decision affects ${decisionItems(d, cs).length} roadmap item(s).`,
          situation: d.subject || d.title,
          options: [
            {
              text: 'Decide now with the current information',
              pro: 'Delivery stays on plan',
              con: 'Higher risk of rework',
            },
            { text: 'Wait one quarter for more information', pro: 'Better informed', con: 'Affected items slip' },
          ],
        }),
      };
    }
    case 'decision_update': {
      const d = get<Decision>('decisions', p.decisionId);
      const cs = cards(store);
      const items = decisionItems(d, cs);
      return {
        user: `${head}Task: a decision was made. Propose the roadmap updates that follow from it; if none, return an empty list.\nDecision: ${d.title}\nWhat was decided: ${(p.text || d.decided?.text || '').slice(0, 3000)}\nAffected items (JSON): ${JSON.stringify(items.map(cardCtx))}\nFields you may change: q (quarter like 27Q3), spec.goal, spec.scope, spec.ac, spec.out.\nReply: {"summary": string, "changes": [{"cardId": string, "field": string, "value": string or [string], "why": string}]}`,
        mockOf: () => ({
          summary: 'One item needs a narrower scope.',
          changes: items.slice(0, 1).map(c => ({
            cardId: c.id,
            field: 'spec.out',
            value: [...c.spec.out, `Not covered after the decision “${d.title}”`],
            why: 'The decision limits the first release.',
          })),
        }),
      };
    }
    case 'pi_scope': {
      const pi = p.pi;
      const cs = store
        .list('cards')
        .map(c => c as unknown as Card)
        .filter(c => c.q === pi && c.kind !== 'moment');
      const cons = [...new Set(cs.flatMap(c => c.concepts))]
        .map(k => store.get('concepts', k) as unknown as Concept)
        .filter(Boolean);
      return {
        user: `${head}Task: write the PI objectives for ${pi}. Count only work planned for this PI.${instr}\nItems (JSON): ${JSON.stringify(cs.map(cardCtx))}\nConcepts (JSON): ${JSON.stringify(cons.map(k => ({ id: k.id, title: k.title, value: k.summary.value, kpis: k.kpis, deliverables: k.deliverables })))}\nReply: {"objectives": [{"title": string, "context": string, "caps": [cardId], "krs": [string], "prio": string, "deps": string, "deadline": string, "clarify": string, "goal": "G1"|""}]}`,
        mockOf: () => ({
          objectives: cons.map(k => ({
            title: k.title,
            context: `We deliver ${k.title} increments in ${qLabel(pi)} so that ${k.summary.value || 'users get value'}.`,
            caps: cs.filter(c => c.concepts[0] === k.id).map(c => c.id),
            krs: ['X items accepted by the product owner (X)'],
            prio: 'Plannable',
            deps: '',
            deadline: '',
            clarify: 'Target values',
            goal: cs.find(c => c.concepts[0] === k.id)?.goal || '',
          })),
        }),
      };
    }
    case 'moments': {
      const now = qNow();
      const ms = store
        .list('cards')
        .filter(c => c.kind === 'moment')
        .map(c => (c as unknown as Card).pair?.id);
      const cs = store
        .list('cards')
        .map(c => c as unknown as Card)
        .filter(c => c.kind !== 'moment' && c.status !== 'done' && qIdx(c.q) >= qIdx(now) && !ms.includes(c.id));
      return {
        user: `${head}Task: propose marketable moments (at most 12).\nFuture capabilities without a moment (JSON): ${JSON.stringify(cs.map(c => ({ id: c.id, title: c.title, quarter: c.q, lanes: c.lanes, goal: c.spec.goal })))}\nReply: {"moments": [{"cardId": string, "title": string, "outcome": string, "surface": string}]}`,
        mockOf: () => ({
          moments: cs.slice(0, 3).map(c => ({
            cardId: c.id,
            title: `${c.title} is live`,
            outcome: `Customers notice: ${c.title.toLowerCase()}.`,
            surface: c.lanes[0] || '',
          })),
        }),
      };
    }
    case 'dependencies': {
      const cons = store.list('concepts').map(c => c as unknown as Concept);
      const g = store.get('graph', 'main') as unknown as { edges: unknown[] } | undefined;
      return {
        user: `${head}Task: find dependencies between these concepts.\nConcepts (JSON): ${JSON.stringify(cons.map(k => ({ id: k.id, title: k.title, summary: k.summary, elements: k.elements.map(e => e.name), external: k.external })))}\nExisting links (JSON): ${JSON.stringify(g?.edges || [])}\nReply: {"edges": [{"a": conceptId, "b": conceptId, "kind": "prerequisite"|"related", "label": string, "evidence": string, "confidence": "high"|"medium"|"low"}]}`,
        mockOf: () => ({
          edges:
            cons.length > 2
              ? [
                  {
                    a: cons[2].id,
                    b: cons[1].id,
                    kind: 'related',
                    label: 'shared tariff data',
                    evidence: 'Both use tariffs per country.',
                    confidence: 'medium',
                  },
                ]
              : [],
        }),
      };
    }

    case 'exposure': {
      const x = store.get('extdeps', p.extId) as unknown as ExtDep | undefined;
      if (!x) throw new WriteError(404, 'external dependency not found');
      const cs = [...cards(store).values()];
      const k = extConflict(x, cs);
      return {
        user: `${head}Task: propose the exposure of this external dependency.${instr}\nDependency (JSON): ${JSON.stringify({ name: x.name, org: x.org, type: x.type, desc: x.desc, expected: x.due, status: x.status, evidence: x.evidence, timing_conflict: k ? `expected ${k.due}, “${k.card.title}” starts ${k.start}` : null, affected: extItems(x, cs).map(c => ({ title: c.title, quarter: c.q, status: c.status, kind: c.kind })) })}\nReply: {"level": "high"|"mid"|"low", "why": string}`,
        mockOf: () => ({
          level: k ? 'high' : extItems(x, cs).length ? 'mid' : 'low',
          why: k
            ? `Arrives after “${k.card.title}” starts; no workaround is recorded.`
            : 'Arrives in time; consequence of a delay is limited.',
        }),
      };
    }
    case 'mockup': {
      const ds = store.get('settings', 'design') as unknown as DesignSystem | undefined;
      let name = '',
        desc = '';
      if (p.cardId) {
        const c = get<Card>('cards', p.cardId);
        name = c.title;
        desc = [c.spec.goal, ...c.spec.scope].filter(Boolean).join('. ');
      } else {
        const k = get<Concept>('concepts', p.conceptId);
        const e = k.elements.find(x => x.id === p.elementId);
        if (!e) throw new WriteError(404, 'element not found');
        name = e.name;
        desc = `${e.desc} (concept: ${k.title}; ${k.summary.pill})`;
      }
      const plat = p.platform === 'web' ? 'web' : 'mobile';
      return {
        user: `${head}Task: sketch the screens (${plat}) for “${name}”.${instr}\nWhat it does: ${desc.slice(0, 2000)}\nDesign system: ${ds?.name ? `${ds.name}. ${ds.text}`.slice(0, 3000) : 'none — use common patterns'}${ds?.nav?.length ? `\nMobile navigation: ${ds.nav.join(', ')}` : ''}${ds?.menu?.length ? `\nWeb menu: ${ds.menu.join(', ')}` : ''}\nBlock types: title, text, button, input, list (items), card (text + items), tabs (items), notice, image.\nReply: {"screens": [{"title": string, "blocks": [{"t": type, "text": string, "items": [string]}]}]}`,
        mockOf: () => ({ screens: mockupRules(name, desc) }),
      };
    }
    case 'one_pager': {
      const k = get<Concept>('concepts', p.conceptId);
      const tpl = store.get('settings', 'onepager') as unknown as OnePagerTemplate | undefined;
      const boxes = tpl?.boxes?.length === 6 ? tpl.boxes : OP_BOXES;
      const cs = [...cards(store).values()];
      return {
        user: `${head}Task: write a one-page summary of this concept for a sponsor. Boxes in this order (titles fixed): ${boxes.map((b, i) => `${i + 1}. ${b}`).join('; ')}. Key figures (3–4) only from the KPIs given, with their source.${instr}\nConcept (JSON): ${JSON.stringify({ title: k.title, status: k.status, summary: k.summary, kpis: k.kpis, vision: k.vision, elements: k.elements.map(e => ({ name: e.name, desc: e.desc })), flow: k.flow, deliverables: k.deliverables.map(d => ({ name: d.name, exit: d.exit })), external: k.external, open_questions: k.questions.filter(q => q.state === 'open').map(q => q.q) })}\nReply: {"title": string, "meta": string, "stats": [{"k": string, "v": string, "src": string}], "boxes": [{"h": string, "items": [string]}]}`,
        mockOf: () => {
          const r = onePagerRules(k, cs, boxes);
          return { title: r.title, meta: r.meta, stats: r.stats, boxes: r.boxes };
        },
      };
    }
    case 'concept_from_text': {
      const text = String(p.text || '').slice(0, 20000);
      if (!text.trim()) throw new WriteError(400, 'paste the text first');
      return {
        user: `${head}Task: turn this text into a service concept.${instr}\nText:\n${text}\nReply: {"title": string, "summary": {"pill": string, "problem": string, "goal": string, "why": string, "value": string}, "elements": [{"name": string, "desc": string}], "flow": [string], "kpis": [{"name": string, "what": string, "base": string, "target": string}], "external": [string], "questions": [string]}`,
        mockOf: () => {
          const first = text
            .split('\n')
            .map(x => x.trim())
            .filter(Boolean);
          return {
            title: (first[0] || 'New concept').slice(0, 80),
            summary: { pill: (first[1] || '').slice(0, 140), problem: '', goal: '', why: '', value: '' },
            elements: first.slice(2, 5).map(n => ({ name: n.slice(0, 60), desc: '' })),
            flow: [],
            kpis: [],
            external: [],
            questions: ['Who is the owner?'],
          };
        },
      };
    }
    case 'derive': {
      const st = store.get('strategy', 'main') as unknown as Strategy | undefined;
      const g = st?.goals.find(x => x.id === p.goalId);
      if (!g) throw new WriteError(404, 'goal not found');
      const serving = [...cards(store).values()].filter(c => c.goal === g.id);
      const lanes = store.list('lanes').map(l => l.id);
      return {
        user: `${head}Task: derive capabilities for the goal ${g.id} “${g.title}” (outcome: ${g.outcome}; measure: ${g.measure}${g.target ? `; target: ${g.target}` : ''}).${instr}\nAlready serving it: ${JSON.stringify(serving.map(c => ({ title: c.title, quarter: c.q })))}\nLanes: ${lanes.join(', ')}. Quarters look like ${qNow()}.\nReply: {"capabilities": [{"title": string, "why": string, "contribution": string, "lanes": [string], "q": string}]}`,
        mockOf: () => ({
          capabilities: [
            {
              title: `${g.title}: first step`,
              why: `Moves ${g.measure || 'the measure'}.`,
              contribution: '[to clarify] expected effect',
              lanes: lanes.slice(0, 1),
              q: qAdd(qNow(), 1),
            },
            {
              title: `${g.title}: follow-up`,
              why: 'Builds on the first step.',
              contribution: '[to clarify]',
              lanes: lanes.slice(1, 2),
              q: qAdd(qNow(), 2),
            },
          ],
        }),
      };
    }
  }
  throw new WriteError(400, 'unknown task');
}
export function improvePrompt(store: Store, t: AiTask) {
  const k = store.get('skills', t) as unknown as Skill;
  const open = (k.feedback || []).filter(f => !f.applied);
  return {
    user: `${GUARD}\nTask: improve the team’s guideline for the AI task “${k.title}” using the feedback. Keep what still holds, fix what the feedback shows, max 140 words, imperative voice.\nCurrent guideline:\n${k.text}\nFeedback:\n${open.map(f => `- ${f.reasons.join(', ')}${f.note ? ': ' + f.note : ''}`).join('\n')}\nReply: {"text": string, "changes": [string]}`,
    mockOf: () => ({
      text: `${k.text}\n${open
        .map(f => f.note)
        .filter(Boolean)
        .join(' ')}`.trim(),
      changes: open.map(f => `Takes into account: ${f.note || f.reasons.join(', ')}`),
    }),
  };
}
