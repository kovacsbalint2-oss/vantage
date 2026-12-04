import { useEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { api, ApiError } from './api';

/* ---- modal host: one modal at a time, opened imperatively; resolves with a value ---- */
type M = {
  id: number;
  node: (close: (v?: unknown) => void) => ReactNode;
  resolve: (v: unknown) => void;
  wide?: boolean;
};
let stack: M[] = [];
let ver = 0;
const ls = new Set<() => void>();
let nextId = 1;
const emit = () => {
  ver++;
  ls.forEach(l => l());
};
export function openModal<T = unknown>(
  node: (close: (v?: T) => void) => ReactNode,
  wide = false,
): Promise<T | undefined> {
  return new Promise(resolve => {
    stack = [...stack, { id: nextId++, node: node as M['node'], resolve: resolve as M['resolve'], wide }];
    emit();
  });
}
export function ModalHost() {
  useSyncExternalStore(
    f => {
      ls.add(f);
      return () => {
        ls.delete(f);
      };
    },
    () => ver,
  );
  const top = stack[stack.length - 1];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!top) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const f = el?.querySelector<HTMLElement>('[autofocus],input,textarea,select,button');
    f?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(top, undefined);
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      prev?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per opened dialog, not on every render of it
  }, [top?.id]);
  if (!top) return null;
  return (
    <div className="mwrap" role="presentation">
      <div className="mscrim" onClick={() => close(top, undefined)} />
      <div ref={ref} className={`modal${top.wide ? ' wide' : ''}`} role="dialog" aria-modal="true">
        {top.node(v => close(top, v))}
      </div>
    </div>
  );
}
function close(m: M, v: unknown) {
  stack = stack.filter(x => x !== m);
  emit();
  m.resolve(v);
}

/* ---- toast ---- */
let toastT: ReturnType<typeof setTimeout> | undefined;
export function toast(msg: string) {
  let el = document.getElementById('toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => el!.classList.remove('on'), 3500);
}

/* ---- name before the first change ---- */
export async function ensureName(): Promise<boolean> {
  if (api.name) return true;
  const n = await openModal<string>(close => <NameForm onDone={close} />);
  if (n) api.setName(n);
  return !!n;
}
function NameForm({ onDone }: { onDone: (v?: string) => void }) {
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        const v = String(new FormData(e.currentTarget).get('n') || '').trim();
        if (v) onDone(v);
      }}
    >
      <h3>Your name</h3>
      <p className="hint">
        Changes are logged with the author’s name. Give it once; you can change it later from the name badge.
      </p>
      <label className="field">
        Name
        <input name="n" autoFocus required maxLength={80} defaultValue={api.name} />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancel
        </button>
        <button className="btn pri">Save</button>
      </div>
    </form>
  );
}
export async function editName() {
  const n = await openModal<string>(close => <NameForm onDone={close} />);
  if (n) api.setName(n);
}

/* ---- every write goes through here: name check, read-only check, conflict dialog ---- */
export async function write<T>(fn: (force?: string[]) => Promise<T>, label = 'saving'): Promise<T | undefined> {
  if (!api.canWrite) {
    toast('Read-only access: you can view everything but not change it.');
    return;
  }
  if (!(await ensureName())) return;
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiError && e.status === 409 && e.conflicts?.length) {
      const keep = await openModal<string[]>(close => <ConflictForm conflicts={e.conflicts!} onDone={close} />);
      if (keep?.length) {
        try {
          return await fn(keep);
        } catch (e2) {
          toast(`Error while ${label}: ${(e2 as Error).message}`);
        }
      } else {
        await api.poll();
        toast('Kept the other version.');
      }
      return;
    }
    toast(`Error while ${label}: ${(e as Error).message}`);
  }
}
const show = (v: unknown) => (v == null || v === '' ? '—' : typeof v === 'string' ? v : JSON.stringify(v));
function ConflictForm({
  conflicts,
  onDone,
}: {
  conflicts: NonNullable<ApiError['conflicts']>;
  onDone: (v?: string[]) => void;
}) {
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        onDone(conflicts.filter(c => fd.get(c.field) === 'mine').map(c => c.field));
      }}
    >
      <h3>Someone changed the same field</h3>
      <p className="hint">
        Another person saved a different value while you were editing. Choose which one stays, field by field.
      </p>
      {conflicts.map(c => (
        <fieldset key={c.field} className="conf">
          <legend>{c.field}</legend>
          <label>
            <input type="radio" name={c.field} value="theirs" defaultChecked /> Theirs: <q>{show(c.theirs)}</q>
          </label>
          <label>
            <input type="radio" name={c.field} value="mine" /> Mine: <q>{show(c.mine)}</q>
          </label>
        </fieldset>
      ))}
      <div className="acts">
        <button className="btn pri">Save choice</button>
      </div>
    </form>
  );
}

/* ---- unsaved changes guard ---- */
const dirtyKeys = new Set<string>();
export const setDirty = (key: string, on: boolean) => {
  if (on) dirtyKeys.add(key);
  else dirtyKeys.delete(key);
};
export const isDirty = () => dirtyKeys.size > 0;
window.addEventListener('beforeunload', e => {
  if (dirtyKeys.size > 0) {
    e.preventDefault();
    e.returnValue = '';
  }
});
export const confirmLeave = () => !isDirty() || window.confirm('You have unsaved changes. Leave without saving?');
