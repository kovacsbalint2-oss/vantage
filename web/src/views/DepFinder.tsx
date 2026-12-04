import { upsert } from '../lib/data';
import { useState } from 'react';
import { type Graph, type GraphNode } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { aiFeedback, aiReady, runAi } from '../aiui';
import { openModal, toast } from '../ui';
import { rid } from '../components/kit';

/** AI dependency finder: proposed links between concepts, accepted ones go to the concept map. */
type Edge = {
  a: string;
  b: string;
  kind: 'prerequisite' | 'related';
  label: string;
  evidence: string;
  confidence: string;
  sel: boolean;
};
export function DepFinder() {
  const a = useApi();
  if (!aiReady()) return null;
  const go = async () => {
    const r = await runAi<{ edges: Omit<Edge, 'sel'>[] }>('dependencies', {});
    if (!r) return;
    const es = (r.edges || [])
      .filter(e => a.data.concepts.has(e.a) && a.data.concepts.has(e.b) && e.a !== e.b)
      .map(e => ({ ...e, sel: e.confidence !== 'low' }));
    if (!es.length) {
      toast('No new dependencies found.');
      return;
    }
    const pick = await openModal<Edge[]>(close => <EdgePick es={es} onDone={close} />, true);
    if (!pick) {
      aiFeedback('dependencies', 'Dependency finder');
      return;
    }
    if (!pick.length) return;
    const g = a.data.graph.get('main') || { nodes: [] as GraphNode[], edges: [] as Graph['edges'] };
    const nodes = [...g.nodes];
    const node = (cid: string) => {
      let n = nodes.find(x => x.ref?.id === cid);
      if (!n) {
        n = {
          id: rid('n'),
          kind: 'concept',
          ref: { type: 'concept', id: cid },
          label: a.data.concepts.get(cid)!.title,
          x: 40 + (nodes.length % 4) * 230,
          y: 40 + Math.floor(nodes.length / 4) * 90,
        };
        nodes.push(n);
      }
      return n.id;
    };
    const edges = [
      ...g.edges,
      ...pick.map(e => ({ id: rid('e'), a: node(e.a), b: node(e.b), kind: e.kind, label: e.label })),
    ];
    const ok = await upsert<Graph>('graph', 'main', { nodes, edges }, `✦ ${pick.length} dependency link(s) accepted`);
    if (ok) toast(`${pick.length} link(s) added to the map.`);
  };
  return (
    <button type="button" className="btn sm ai" onClick={go}>
      ✦ Find dependencies
    </button>
  );
}
function EdgePick({ es, onDone }: { es: Edge[]; onDone: (v?: Edge[]) => void }) {
  const [s, setS] = useState(es);
  const t = (id: string) => api.data.concepts.get(id)?.title || id;
  return (
    <div>
      <h3>✦ Proposed dependencies</h3>
      <p className="hint">Each link comes with the evidence the AI found. Accept only what you can confirm.</p>
      {s.map((e, i) => (
        <label key={i} className="chk opt">
          <input
            type="checkbox"
            checked={e.sel}
            onChange={x => setS(s.map((y, j) => (j === i ? { ...y, sel: x.target.checked } : y)))}
          />{' '}
          <span>
            <b>{t(e.a)}</b> {e.kind === 'prerequisite' ? 'needs' : 'relates to'} <b>{t(e.b)}</b> — {e.label}{' '}
            <span className="hint">
              ({e.confidence}) {e.evidence}
            </span>
          </span>
        </label>
      ))}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Discard
        </button>
        <button type="button" className="btn pri" onClick={() => onDone(s.filter(x => x.sel))}>
          Add selected to the map
        </button>
      </div>
    </div>
  );
}
