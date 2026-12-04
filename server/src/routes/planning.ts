import { WriteError } from '../store.js';
import { piDraft } from '../pi.js';
import { isQ } from '@vantage/shared';
import type { Ctx } from './context.js';

/** Rule-based PI scope draft. */
export function registerPlanning(ctx: Ctx) {
  const { app, store } = ctx;
  app.get('/api/pi/:q/draft', async r => {
    const q = (r.params as { q: string }).q;
    if (!isQ(q)) throw new WriteError(400, 'quarter like 27Q1');
    return { pi: q, objectives: piDraft(store, q), engine: 'rules' };
  });
}
