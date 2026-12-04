import { useMemo, useState } from 'react';
import { qLabel } from '@vantage/shared';
import { api } from '../api';
import { openCard } from './CardDrawer';
import { openDecision } from './Decisions';
/** state and actions of Search */
function useSearchState({ onPick }: { onPick: (v?: unknown) => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const items = useMemo(() => {
    const d = api.data,
      s = q.toLowerCase().trim();
    if (!s) return [];
    const r: { t: string; k: string; go: () => void }[] = [];
    d.cards.forEach(c => {
      if (`${c.title} ${c.spec.goal}`.toLowerCase().includes(s))
        r.push({
          t: c.title,
          k: `${c.kind === 'moment' ? 'Marketable moment' : 'Capability'} · ${qLabel(c.q)}`,
          go: () => {
            location.hash = '#/roadmap';
            openCard(c.id);
          },
        });
    });
    d.concepts.forEach(c => {
      if (`${c.title} ${c.summary.pill}`.toLowerCase().includes(s))
        r.push({
          t: c.title,
          k: `Concept · ${c.status}`,
          go: () => {
            location.hash = `#/concepts/${c.id}`;
          },
        });
    });
    d.decisions.forEach(c => {
      if (`${c.title} ${c.subject}`.toLowerCase().includes(s))
        r.push({
          t: c.title,
          k: `Decision · ${c.status}`,
          go: () => {
            openDecision(c.id);
          },
        });
    });
    d.strategy.get('main')?.goals.forEach(g => {
      if (`${g.title} ${g.outcome}`.toLowerCase().includes(s))
        r.push({
          t: `${g.id} ${g.title}`,
          k: 'Strategic goal',
          go: () => {
            location.hash = '#/strategy';
          },
        });
    });
    return r.slice(0, 30);
  }, [q]);
  const pick = (n: number) => {
    const it = items[n];
    if (!it) return;
    onPick();
    it.go();
  };
  return { q, setQ, i, setI, items, pick };
}
type SearchState = ReturnType<typeof useSearchState>;

/** search everything: capabilities, moments, concepts, decisions, strategic goals; Enter or click jumps there */
export function Search({ onPick }: { onPick: (v?: unknown) => void }) {
  const s = useSearchState({ onPick });
  const { q, setQ, i, setI, items, pick } = s;
  return (
    <div className="search-p">
      <label className="field">
        Search everything
        <input
          type="search"
          autoFocus
          value={q}
          onChange={e => {
            setQ(e.target.value);
            setI(0);
          }}
          onKeyDown={e => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setI(Math.min(items.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setI(Math.max(0, i - 1));
            } else if (e.key === 'Enter') pick(i);
          }}
          placeholder="Capabilities, moments, concepts, decisions, goals"
          role="combobox"
          aria-expanded={items.length > 0}
          aria-controls="srl"
        />
      </label>
      <SearchResults s={s} />
    </div>
  );
}

/** result list */
function SearchResults({ s }: { s: SearchState }) {
  const { q, i, items, pick } = s;
  return (
    <ul id="srl" role="listbox" className="srl">
      {items.map((it, n) => (
        <li key={n} role="option" aria-selected={n === i}>
          <button type="button" onClick={() => pick(n)}>
            <b>{it.t}</b>
            <span>{it.k}</span>
          </button>
        </li>
      ))}
      {q && !items.length && <li className="hint">Nothing found.</li>}
    </ul>
  );
}
