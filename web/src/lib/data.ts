import type { Card, Rec } from '@vantage/shared';
import { api } from '../api';
import { write } from '../ui';

export const nowIso = () => new Date().toISOString();
export const allCards = (): Card[] => [...api.data.cards.values()];
export const splitLines = (s: string) =>
  s
    .split('\n')
    .map(x => x.trim())
    .filter(Boolean);

/** creates a record with a fixed id, or patches it when it exists (settings, the PI scope of a quarter, the main map) */
export async function upsert<T extends Rec>(
  col: 'settings' | 'piscopes' | 'graph',
  id: string,
  data: Partial<T>,
  reason: string,
) {
  const exists = (api.data[col] as Map<string, Rec>).has(id);
  return write(async force => {
    if (exists) return api.patch<T>(col, id, data, reason, force);
    await api.req('POST', `/api/${col}`, { id, data, reason });
    await api.poll();
    return true;
  });
}
