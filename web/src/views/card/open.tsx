import { useSyncExternalStore } from 'react';
import { confirmLeave } from '../../ui';

/* drawer state: which card is open */
let openId: string | null = null;

let focusTitle = false;
/** true once after openCard(id, true): the drawer selects the title for editing */
export function takeFocusTitle() {
  const f = focusTitle;
  focusTitle = false;
  return f;
}

const ls = new Set<() => void>();

export let v = 0;

/** highlights the open item wherever it is shown, and lets the page make room for the drawer */
function markOpen(id: string | null) {
  let st = document.getElementById('open-card-style');
  if (!st) {
    st = document.createElement('style');
    st.id = 'open-card-style';
    document.head.appendChild(st);
  }
  st.textContent = id ? `.card[data-id="${CSS.escape(id)}"]{outline:2px solid var(--fg);outline-offset:2px}` : '';
  document.body.classList.toggle('drawer-open', !!id);
}

export function openCard(id: string | null, edit = false) {
  if (openId && id !== openId && !confirmLeave()) return;
  openId = id;
  focusTitle = edit;
  markOpen(id);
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
