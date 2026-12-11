import { useEffect, useState } from 'react';
import { isQ, qAdd, qIdx, qNow, type Card, type Lane, type LogEntry, type Strategy } from '@vantage/shared';
import { api } from '../../api';
import { setDirty } from '../../ui';

const lines = (s: string) =>
  s
    .split('\n')
    .map(x => x.trim())
    .filter(Boolean);

/** a text field saved on blur; while typing it marks the page dirty */
export function Field({
  id,
  label,
  value,
  onSave,
  area,
  list,
  ro,
  hint,
  ai,
}: {
  id: string;
  label: string;
  value: string | string[];
  onSave: (v: string | string[]) => void;
  area?: boolean;
  list?: boolean;
  ro?: boolean;
  hint?: string;
  ai?: React.ReactNode;
}) {
  const init = Array.isArray(value) ? value.join('\n') : value;
  const [t, setT] = useState(init);
  useEffect(() => {
    setT(init);
    setDirty(id, false);
  }, [init, id]);
  const save = () => {
    setDirty(id, false);
    if (t !== init) onSave(list ? lines(t) : t.trim());
  };
  const common = {
    id,
    value: t,
    readOnly: ro,
    onChange: (e: { target: { value: string } }) => {
      setT(e.target.value);
      setDirty(id, e.target.value !== init);
    },
    onBlur: save,
  };
  return (
    <label className="field" htmlFor={id}>
      <span className="flab">
        {label}
        {hint && <span className="hint"> {hint}</span>}
        {ai}
      </span>
      {area || list ? (
        <textarea rows={list ? Math.max(3, t.split('\n').length + 1) : 3} {...common} />
      ) : (
        <input
          {...common}
          onKeyDown={e => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      )}
    </label>
  );
}

/** what the drawer sections share: the item, permissions and the save helpers */
export type Section = {
  c: Card;
  ro: boolean;
  cards: Map<string, Card>;
  strat: Strategy | undefined;
  save: (set: Partial<Card>, reason?: string) => Promise<unknown>;
  spec: (k: keyof Card['spec']) => (val: string | string[]) => void;
  legal: (k: keyof Card['legal']) => (val: string | string[]) => void;
  quarters: string[];
  dependents: Card[];
  late: Card[];
  moment: boolean;
  lanes: Lane[];
  a: typeof api;
  log: LogEntry[] | null;
  setLog: (l: LogEntry[] | null) => void;
  showLog: () => void;
};

/** quarters offered in the picker: from before the earliest planned item to well after the latest */
export function quarterOptions(cards: Map<string, Card>) {
  const now = qNow();
  const qs = [...cards.values()].map(x => x.q).filter(isQ);
  const lo = qs.reduce((m, x) => (qIdx(x) < qIdx(m) ? x : m), now),
    hi = qs.reduce((m, x) => (qIdx(x) > qIdx(m) ? x : m), qAdd(now, 7));
  const out = [];
  for (let i = qIdx(lo) - 1; i <= qIdx(hi) + 4; i++) out.push(qAdd('00Q1', i));
  return out;
}
