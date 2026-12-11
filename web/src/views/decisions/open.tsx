import { useSyncExternalStore } from 'react';
import { api } from '../../api';

/* decision panel state */
let openId: string | null = null;

const ls = new Set<() => void>();

export let v = 0;

export function openDecision(id: string | null) {
  openId = id;
  v++;
  ls.forEach(l => l());
}

export const useOpen = () => {
  useSyncExternalStore(
    f => {
      ls.add(f);
      return () => {
        ls.delete(f);
      };
    },
    () => v,
  );
  return openId;
};

export const ctitle = (k: string) => api.data.concepts.get(k)?.title || '—';
