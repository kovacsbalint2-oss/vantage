import { useEffect, useState, type ReactNode } from 'react';
import { setDirty } from '../ui';
/** small form kit: edit buffers that mark the page dirty until saved */
export function useBuffer<T>(value: T, key: string): [T, (v: T) => void, boolean, () => void] {
  const [v, setV] = useState<T>(value);
  const json = JSON.stringify(value);
  useEffect(() => {
    setV(value);
  }, [json, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = JSON.stringify(v) !== json;
  useEffect(() => {
    setDirty(key, changed);
    return () => setDirty(key, false);
  }, [changed, key]);
  return [v, setV, changed, () => setV(value)];
}
export function Text({
  label,
  value,
  onChange,
  area,
  rows,
  hint,
  ro,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  area?: boolean;
  rows?: number;
  hint?: string;
  ro?: boolean;
}) {
  return (
    <label className="field">
      {label}
      {hint && <span className="hint"> {hint}</span>}
      {area ? (
        <textarea rows={rows || 3} value={value} readOnly={ro} onChange={e => onChange(e.target.value)} />
      ) : (
        <input value={value} readOnly={ro} onChange={e => onChange(e.target.value)} />
      )}
    </label>
  );
}
export function Lines({
  label,
  value,
  onChange,
  hint,
  ro,
}: {
  label: string;
  value: string[];
  onChange: (v: string[]) => void;
  hint?: string;
  ro?: boolean;
}) {
  const [t, setT] = useState(value.join('\n'));
  useEffect(() => {
    if (
      t
        .split('\n')
        .map(x => x.trim())
        .filter(Boolean)
        .join('\n') !== value.join('\n')
    )
      setT(value.join('\n'));
  }, [value.join('\n')]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <label className="field">
      {label}
      <span className="hint"> {hint || 'one per line'}</span>
      <textarea
        rows={Math.max(3, t.split('\n').length + 1)}
        value={t}
        readOnly={ro}
        onChange={e => {
          setT(e.target.value);
          onChange(
            e.target.value
              .split('\n')
              .map(x => x.trim())
              .filter(Boolean),
          );
        }}
      />
    </label>
  );
}
/** rows of objects: add, remove, reorder */
export function Rows<T extends object>({
  items,
  onChange,
  blank,
  render,
  label,
  ro,
}: {
  items: T[];
  onChange: (v: T[]) => void;
  blank: () => T;
  render: (it: T, set: (p: Partial<T>) => void, i: number) => ReactNode;
  label: string;
  ro?: boolean;
}) {
  const set = (i: number) => (p: Partial<T>) => onChange(items.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const move = (i: number, d: number) => {
    const a = [...items];
    const [x] = a.splice(i, 1);
    a.splice(i + d, 0, x);
    onChange(a);
  };
  return (
    <div className="rows">
      <div className="rowsh">
        <b>{label}</b>
        {!ro && (
          <button type="button" className="btn sm" onClick={() => onChange([...items, blank()])}>
            + Add
          </button>
        )}
      </div>
      {items.map((it, i) => (
        <div className="rowi" key={i}>
          <div className="rowb">{render(it, set(i), i)}</div>
          {!ro && (
            <div className="rowa">
              <button type="button" className="ib" aria-label="Move up" disabled={!i} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button
                type="button"
                className="ib"
                aria-label="Move down"
                disabled={i === items.length - 1}
                onClick={() => move(i, 1)}
              >
                ↓
              </button>
              <button
                type="button"
                className="ib"
                aria-label="Remove"
                onClick={() => onChange(items.filter((_, k) => k !== i))}
              >
                ✕
              </button>
            </div>
          )}
        </div>
      ))}
      {!items.length && <p className="hint">None yet.</p>}
    </div>
  );
}
export const rid = (p = '') => p + Math.random().toString(36).slice(2, 8);
export function Tabs<K extends string>({
  tabs,
  cur,
  onPick,
  label,
}: {
  tabs: [K, string][];
  cur: K;
  onPick: (k: K) => void;
  label: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map(([k, l], i) => (
        <button key={k} type="button" role="tab" aria-selected={cur === k} onClick={() => onPick(k)}>
          <span className="tn">{i + 1}</span>
          {l}
        </button>
      ))}
    </div>
  );
}
