import { WriteError } from '../store.js';
import { buildTask, callModel, improvePrompt, parseJson } from '../ai.js';
import { AI_TASKS, cleanScreens, isQ, type AiTask, type Feedback, type ProposalItem } from '@vantage/shared';
import type { Ctx } from './context.js';

/** AI tasks (admin only), the guideline improver and team feedback; results are proposals a person reviews. */
export function registerAi(ctx: Ctx) {
  const { app, store, ai, writer } = ctx;
  /* AI: admin only; the server builds the context from the stored data; results are proposals the person reviews */
  const turns = new Map<string, number>();
  const scripted = (key: string) => {
    const v = ai.script?.[key];
    if (v === undefined) return undefined;
    if (!Array.isArray(v)) return v as Record<string, unknown>;
    const i = turns.get(key) || 0;
    turns.set(key, i + 1);
    return v[i % v.length] as Record<string, unknown>;
  };
  const run = async (user: string, mockOf: () => Record<string, unknown>, key = '') =>
    ai.provider === 'mock'
      ? structuredClone(scripted(key) ?? mockOf())
      : parseJson(
          await callModel(
            ai,
            'You are the planning assistant of a product team. Follow the rules in the message exactly.',
            user,
          ),
        );
  app.post('/api/ai/:task', async r => {
    const t = (r.params as { task: string }).task as AiTask;
    if (!AI_TASKS.includes(t)) throw new WriteError(404, 'unknown AI task');
    const by = writer(r, true);
    const p = (r.body || {}) as Record<string, string>;
    const { user, mockOf } = buildTask(store, t, p);
    const out = await run(user, mockOf, t);
    store.logSystem(by, `AI: ${t}`, p.cardId || p.decisionId || p.pi || '');
    if (t === 'exposure') {
      if (!['high', 'mid', 'low'].includes(String(out.level)))
        throw new WriteError(502, 'The AI gave no usable exposure level.');
      const x = store.get('extdeps', p.extId)!;
      store.update(
        'extdeps',
        p.extId,
        {
          baseRev: x.rev,
          base: { aiExposure: x.aiExposure },
          set: { aiExposure: { level: out.level, why: String(out.why || '') } },
          reason: 'AI exposure proposal (not applied)',
        },
        by,
      );
    }
    if (t === 'mockup') out.screens = cleanScreens(out.screens);
    if (t === 'legal' && out.suggested === 'green') {
      out.suggested = null;
      out.note = 'The AI suggested green; the system does not accept that — only a person sets green.';
    }
    if (t === 'decision_update') {
      const d = store.get('decisions', p.decisionId)!;
      const allowed = new Set(['q', 'spec.goal', 'spec.scope', 'spec.ac', 'spec.out']);
      const items: ProposalItem[] = (
        (out.changes as { cardId: string; field: string; value: unknown; why: string }[]) || []
      )
        .filter(x => store.get('cards', x.cardId) && allowed.has(x.field) && (x.field !== 'q' || isQ(x.value)))
        .map(x => {
          const c = store.need('cards', x.cardId);
          return x.field === 'q'
            ? { op: 'move', cardId: x.cardId, from: c.q, to: String(x.value), reason: x.why, sel: true }
            : {
                op: 'field',
                cardId: x.cardId,
                field: x.field,
                from: x.field.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], c),
                to: x.value,
                reason: x.why,
                sel: true,
              };
        });
      if (!items.length)
        return { summary: out.summary, proposal: null, note: 'The decision does not need a roadmap update.' };
      const prop = store.create(
        'proposals',
        {
          title: `After the decision “${d.title}”`,
          summary: String(out.summary || ''),
          source: `decision:${d.id}`,
          status: 'pending',
          items,
        },
        by,
        'AI proposal after a decision',
      );
      return { summary: out.summary, proposal: prop };
    }
    return out;
  });
  app.post('/api/ai-improve/:task', async r => {
    const t = (r.params as { task: string }).task as AiTask;
    if (!AI_TASKS.includes(t)) throw new WriteError(404, 'unknown AI task');
    writer(r, true);
    const { user, mockOf } = improvePrompt(store, t);
    return run(user, mockOf, `improve:${t}`);
  });
  app.post('/api/skills/:task/feedback', async r => {
    const t = (r.params as { task: string }).task;
    const by = writer(r);
    const k = store.get('skills', t);
    if (!k) throw new WriteError(404, 'unknown skill');
    const b = r.body as { reasons?: string[]; note?: string; excerpt?: string };
    const f: Feedback = {
      at: new Date().toISOString(),
      by,
      reasons: (b.reasons || []).slice(0, 8).map(String),
      note: String(b.note || '').slice(0, 1000),
      excerpt: String(b.excerpt || '').slice(0, 400),
      applied: false,
    };
    return store.update(
      'skills',
      t,
      {
        baseRev: k.rev,
        base: {},
        set: { feedback: [...(k.feedback || []), f].slice(-80) },
        force: ['feedback'],
        reason: `Feedback: ${f.reasons.join(', ')}`,
      },
      by,
    );
  });
}
