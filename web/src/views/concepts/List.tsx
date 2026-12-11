import { useState } from 'react';
import { CONCEPT_STATUS, qIdx, type Concept } from '@vantage/shared';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { write } from '../../ui';
import { ConceptFromText } from '../AiDrafts';
import { ConceptGroup } from './Schedule';
import { blankConcept, cardsOf, conceptLink, half } from './shared';

/** state and actions of ConceptList */
function useConceptListState() {
  const a = useApi();
  const [by, setBy] = useState<'priority' | 'status' | 'half'>('priority');
  const list = [...a.data.concepts.values()].sort((x, y) => x.priority - y.priority);
  const first = (k: string) =>
    cardsOf(k)
      .map(c => c.q)
      .sort((x, y) => qIdx(x) - qIdx(y))[0];
  const groups: [string, Concept[]][] =
    by === 'priority'
      ? [['Priority order', list]]
      : by === 'status'
        ? CONCEPT_STATUS.map(s => [s, list.filter(c => c.status === s)] as [string, Concept[]]).filter(g => g[1].length)
        : Object.entries(
            list.reduce<Record<string, Concept[]>>((m, c) => {
              const q = first(c.id);
              const k = q ? half(q) : 'Not scheduled';
              (m[k] ||= []).push(c);
              return m;
            }, {}),
          ).sort();
  const swap = async (i: number, d: number) => {
    const x = list[i],
      y = list[i + d];
    if (!y) return;
    await write(() =>
      api.batch([
        { col: 'concepts', id: x.id, set: { priority: y.priority }, reason: 'Priority order changed' },
        { col: 'concepts', id: y.id, set: { priority: x.priority }, reason: 'Priority order changed' },
      ]),
    );
  };
  const add = async () => {
    const r = await write(() =>
      api.create<Concept>('concepts', blankConcept(Math.max(0, ...list.map(c => c.priority)) + 1)),
    );
    if (r) location.hash = conceptLink(r.id);
  };
  return { a, by, setBy, list, groups, swap, add };
}

export type ConceptListState = ReturnType<typeof useConceptListState>;

export function ConceptList() {
  const state = useConceptListState();
  const { a, by, setBy, list, groups, add } = state;
  return (
    <section className="view">
      <header className="vrow">
        <h1>Concepts</h1>
        <span className="sp" />
        <a className="btn sm ghost" href="/api/export/concepts" download>
          Export all (HTML)
        </a>
        <ConceptFromText next={Math.max(0, ...list.map(c => c.priority)) + 1} />
        {a.canWrite && (
          <button type="button" className="btn pri sm" onClick={add}>
            + New concept
          </button>
        )}
      </header>
      <p className="hint">
        What we build and why. The priority order is used by the strategic roadmap view, the service timeline and the
        exports.
      </p>
      <div className="tools" role="group" aria-label="Group by">
        {(['priority', 'status', 'half'] as const).map(g => (
          <button key={g} type="button" className={`chipbtn${by === g ? ' on' : ''}`} onClick={() => setBy(g)}>
            {g === 'half' ? 'Half-year' : g === 'status' ? 'Status' : 'Priority'}
          </button>
        ))}
      </div>
      {groups.map(([g, cs]) => (
        <ConceptGroup state={state} key={g} g={g} cs={cs} />
      ))}
      {!list.length && <p className="empty">No concept yet. Start with “New concept”.</p>}
    </section>
  );
}
