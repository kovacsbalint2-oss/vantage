import { useRef, useState, type PointerEvent as RPE } from 'react';
import { qIdx, qLabel, type Graph, type GraphEdge, type GraphNode } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { openModal, toast, write } from '../ui';
import { Tabs, rid } from '../components/kit';
import { openCard } from './CardDrawer';
import { conceptLink } from './Concepts';
import { DepFinder } from './DepFinder';
import { ExtList } from './ExternalDeps';

type T = 'map' | 'items' | 'ext';
export function DependenciesView() {
  const [t, setT] = useState<T>('map');
  return (
    <section className="view">
      <div className="vrow">
        <h1>Dependencies</h1>
        <span className="sp" />
        <DepFinder />
      </div>
      <Tabs<T>
        tabs={[
          ['map', 'Concept map'],
          ['items', 'Item dependencies'],
          ['ext', 'External'],
        ]}
        cur={t}
        onPick={setT}
        label="Dependency views"
      />
      {t === 'map' ? <GraphMap /> : t === 'items' ? <ItemDeps /> : <ExtList />}
    </section>
  );
}
const W = 200,
  H = 56;
function GraphMap() {
  const a = useApi();
  const g = a.data.graph.get('main');
  if (!g)
    return (
      <p className="empty">
        No map yet.{' '}
        {a.canWrite && (
          <button
            type="button"
            className="btn sm"
            onClick={() =>
              write(() => api.create<Graph>('graph', { nodes: [], edges: [] } as Partial<Graph> & { id?: string }))
            }
          >
            Create the map
          </button>
        )}
      </p>
    );
  return <GraphCanvas g={g} />;
}

/** state and actions of GraphCanvas */
function useGraphCanvasState({ g }: { g: Graph }) {
  const a = useApi();
  const ro = !a.canWrite;
  const [link, setLink] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const save = (set: Partial<Graph>, reason: string) => write(f => api.patch<Graph>('graph', 'main', set, reason, f));
  const { svg, P, down, move, up } = useNodeDrag(g, ro, save, n => click(n));
  const click = async (n: GraphNode) => {
    if (link && link !== n.id) {
      const label = await openModal<string>(close => <EdgeForm onDone={close} />);
      setLink(null);
      if (label === undefined) return;
      const [kind, text] = label.split('|');
      await save(
        { edges: [...g.edges, { id: rid('e'), a: link, b: n.id, kind: kind as GraphEdge['kind'], label: text }] },
        'Map: link added',
      );
      return;
    }
    setFocus(focus === n.id ? null : n.id);
  };
  const { addNode, delNode, editEdge } = graphEdits(g, save);
  const near = (id: string) =>
    !focus || id === focus || g.edges.some(e => (e.a === focus && e.b === id) || (e.b === focus && e.a === id));
  const w = Math.max(900, ...g.nodes.map(n => P(n).x + W + 40)),
    h = Math.max(420, ...g.nodes.map(n => P(n).y + H + 40));
  const fn = focus ? g.nodes.find(n => n.id === focus) : null;
  return {
    g,
    ro,
    link,
    setLink,
    focus,
    setFocus,
    svg,
    P,
    down,
    move,
    up,
    click,
    addNode,
    delNode,
    editEdge,
    near,
    w,
    h,
    fn,
  };
}
type GraphCanvasState = ReturnType<typeof useGraphCanvasState>;

/** dragging nodes: positions stay local while dragging and are saved on release; a release without movement is a click */
function useNodeDrag(
  g: Graph,
  ro: boolean,
  save: (set: Partial<Graph>, reason: string) => Promise<unknown>,
  click: (n: GraphNode) => void,
) {
  const [pos, setPos] = useState<Record<string, { x: number; y: number }>>({});
  const drag = useRef<{ id: string; dx: number; dy: number; moved: boolean } | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const P = (n: GraphNode) => pos[n.id] || n;
  const pt = (e: RPE) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: RPE, n: GraphNode) => {
    if (ro) return;
    const p = pt(e);
    drag.current = { id: n.id, dx: p.x - P(n).x, dy: p.y - P(n).y, moved: false };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const move = (e: RPE) => {
    const d = drag.current;
    if (!d) return;
    const p = pt(e);
    d.moved = true;
    setPos({ ...pos, [d.id]: { x: Math.max(0, p.x - d.dx), y: Math.max(0, p.y - d.dy) } });
  };
  const up = async (n: GraphNode) => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved) {
      const q = pos[n.id];
      await save(
        { nodes: g.nodes.map(x => (x.id === n.id ? { ...x, x: Math.round(q.x), y: Math.round(q.y) } : x)) },
        `Map: “${n.label}” moved`,
      );
      setPos({});
      return;
    }
    click(n);
  };
  return { svg, P, down, move, up };
}

/** map edits that need a dialog or a confirmation: add a node, remove a node, edit or remove a link */
function graphEdits(g: Graph, save: (set: Partial<Graph>, reason: string) => Promise<unknown>) {
  const addNode = async () => {
    const r = await openModal<{ kind: GraphNode['kind']; label: string; ref?: string }>(close => (
      <NodeForm onDone={close} />
    ));
    if (!r) return;
    const y = Math.max(40, ...g.nodes.map(n => n.y + 90));
    await save(
      {
        nodes: [
          ...g.nodes,
          {
            id: rid('n'),
            kind: r.kind,
            label: r.label,
            x: 40,
            y: Math.min(y, 600),
            ...(r.ref ? { ref: { type: 'concept' as const, id: r.ref } } : {}),
          },
        ],
      },
      `Map: “${r.label}” added`,
    );
  };
  const delNode = (n: GraphNode) => {
    if (confirm(`Remove “${n.label}” and its links from the map?`))
      save(
        { nodes: g.nodes.filter(x => x.id !== n.id), edges: g.edges.filter(e => e.a !== n.id && e.b !== n.id) },
        `Map: “${n.label}” removed`,
      );
  };
  const editEdge = async (e: GraphEdge) => {
    const r = await openModal<string>(close => <EdgeForm e={e} onDone={close} />);
    if (r === undefined) return;
    if (r === 'DELETE') await save({ edges: g.edges.filter(x => x.id !== e.id) }, 'Map: link removed');
    else {
      const [kind, label] = r.split('|');
      await save(
        { edges: g.edges.map(x => (x.id === e.id ? { ...x, kind: kind as GraphEdge['kind'], label } : x)) },
        'Map: link edited',
      );
    }
  };
  return { addNode, delNode, editEdge };
}

/** the concept map: drag nodes, connect them, edit labels, focus on one concept */
function GraphCanvas({ g }: { g: Graph }) {
  const state = useGraphCanvasState({ g });
  return (
    <>
      <GraphTools state={state} />
      <GraphSvg state={state} />
      <p className="hint">
        Drag nodes to arrange them. Click a node to focus on its links; click a link to edit it. Arrows point from the
        prerequisite to what depends on it.
      </p>
    </>
  );
}
function NodeForm({ onDone }: { onDone: (v?: { kind: GraphNode['kind']; label: string; ref?: string }) => void }) {
  const [kind, setKind] = useState<GraphNode['kind']>('concept');
  const used = new Set(api.data.graph.get('main')?.nodes.map(n => n.ref?.id));
  const cons = [...api.data.concepts.values()].filter(c => !used.has(c.id));
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const ref = String(f.get('ref') || '');
        onDone({
          kind,
          label: kind === 'concept' ? api.data.concepts.get(ref)?.title || '' : String(f.get('l')).trim(),
          ref: kind === 'concept' ? ref : undefined,
        });
      }}
    >
      <h3>Add a node</h3>
      <label className="field">
        Type
        <select value={kind} onChange={e => setKind(e.target.value as GraphNode['kind'])}>
          <option value="concept">Concept</option>
          <option value="external">External organisation or system</option>
          <option value="note">Note</option>
        </select>
      </label>
      {kind === 'concept' ? (
        <label className="field">
          Concept
          <select name="ref" required>
            {cons.map(c => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="field">
          Label
          <input name="l" required autoFocus />
        </label>
      )}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancel
        </button>
        <button className="btn pri" disabled={kind === 'concept' && !cons.length}>
          Add
        </button>
      </div>
    </form>
  );
}
function EdgeForm({ e, onDone }: { e?: GraphEdge; onDone: (v?: string) => void }) {
  return (
    <form
      onSubmit={ev => {
        ev.preventDefault();
        const f = new FormData(ev.currentTarget);
        onDone(`${f.get('k')}|${String(f.get('l')).trim()}`);
      }}
    >
      <h3>{e ? 'Edit link' : 'New link'}</h3>
      <label className="field">
        Kind
        <select name="k" defaultValue={e?.kind || 'prerequisite'}>
          <option value="prerequisite">prerequisite → depends on it</option>
          <option value="related">related</option>
        </select>
      </label>
      <label className="field">
        What exactly the dependency is
        <input name="l" defaultValue={e?.label || ''} />
      </label>
      <div className="acts">
        {e && (
          <button type="button" className="btn danger" onClick={() => onDone('DELETE')}>
            Remove link
          </button>
        )}
        <span className="sp" />
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Cancel
        </button>
        <button className="btn pri">Save</button>
      </div>
    </form>
  );
}
function ItemDeps() {
  const a = useApi();
  const cards = [...a.data.cards.values()].filter(c => c.prereqs.length).sort((x, y) => qIdx(x.q) - qIdx(y.q));
  return (
    <table className="tbl">
      <thead>
        <tr>
          <th>Item</th>
          <th>Quarter</th>
          <th>Depends on</th>
        </tr>
      </thead>
      <tbody>
        {cards.map(c => (
          <tr key={c.id}>
            <td>
              <button type="button" className="linkish" onClick={() => openCard(c.id)}>
                {c.title}
              </button>
            </td>
            <td>{qLabel(c.q)}</td>
            <td>
              {c.prereqs
                .map(p => a.data.cards.get(p))
                .filter(Boolean)
                .map(p => (
                  <div key={p!.id}>
                    <button type="button" className="linkish" onClick={() => openCard(p!.id)}>
                      {p!.title}
                    </button>{' '}
                    <span className={qIdx(p!.q) >= qIdx(c.q) && p!.status !== 'done' ? 'warn' : 'hint'}>
                      {qLabel(p!.q)}
                      {qIdx(p!.q) >= qIdx(c.q) && p!.status !== 'done' ? ' — later than the item' : ''}
                    </span>
                  </div>
                ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** add, connect and focus tools */
function GraphTools({ state }: { state: GraphCanvasState }) {
  const { ro, link, setLink, focus, setFocus, addNode, delNode, fn } = state;
  return (
    <div className="tools">
      {!ro && (
        <>
          <button type="button" className="btn sm" onClick={addNode}>
            + Node
          </button>
          <button
            type="button"
            className={`btn sm${link ? ' pri' : ''}`}
            onClick={() => {
              setLink(link ? null : focus);
              if (!focus) toast('Click a node first, then “Connect”, then the target node.');
            }}
            disabled={!focus && !link}
          >
            {link ? 'Click the target node…' : 'Connect'}
          </button>
        </>
      )}
      {fn && (
        <>
          <span className="hint">
            Focus: <b>{fn.label}</b>
          </span>
          {fn.ref && (
            <a className="btn sm ghost" href={conceptLink(fn.ref.id)}>
              Open concept
            </a>
          )}
          {!ro && (
            <button type="button" className="btn sm danger" onClick={() => delNode(fn)}>
              Remove
            </button>
          )}
          <button type="button" className="btn sm ghost" onClick={() => setFocus(null)}>
            Clear focus
          </button>
        </>
      )}
    </div>
  );
}

/** the drawn map */
function GraphSvg({ state }: { state: GraphCanvasState }) {
  const { g, ro, link, focus, svg, P, down, move, up, click, editEdge, near, w, h } = state;
  return (
    <div className="gwrap">
      <svg
        ref={svg}
        width={w}
        height={h}
        className="gmap"
        role="img"
        aria-label="Concept dependency map"
        onPointerMove={move}
      >
        <defs>
          <marker id="ar" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="8" markerHeight="8" orient="auto">
            <path d="M0 0L10 5L0 10z" fill="currentColor" />
          </marker>
        </defs>
        {g.edges.map(e => {
          const A = g.nodes.find(n => n.id === e.a),
            B = g.nodes.find(n => n.id === e.b);
          if (!A || !B) return null;
          const a1 = P(A),
            b1 = P(B);
          const x1 = a1.x + W,
            y1 = a1.y + H / 2,
            x2 = b1.x,
            y2 = b1.y + H / 2;
          const dim = focus && !(near(e.a) && near(e.b));
          return (
            <g key={e.id} className={`ge k-${e.kind}${dim ? ' dim' : ''}`} onClick={() => !ro && editEdge(e)}>
              <path
                d={`M${x1} ${y1} C${x1 + 80} ${y1} ${x2 - 80} ${y2} ${x2} ${y2}`}
                markerEnd={e.kind === 'prerequisite' ? 'url(#ar)' : undefined}
              />
              <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 6}>
                {e.label}
              </text>
            </g>
          );
        })}
        {g.nodes.map(n => {
          const p = P(n);
          return (
            <g
              key={n.id}
              className={`gn k-${n.kind}${focus === n.id ? ' on' : ''}${near(n.id) ? '' : ' dim'}${link === n.id ? ' src' : ''}`}
              transform={`translate(${p.x} ${p.y})`}
              tabIndex={0}
              role="button"
              aria-label={n.label}
              onPointerDown={e => down(e, n)}
              onPointerUp={() => up(n)}
              onKeyDown={e => {
                if (e.key === 'Enter') click(n);
              }}
            >
              <rect width={W} height={H} />
              <text x={12} y={24}>
                {n.label.length > 26 ? n.label.slice(0, 25) + '…' : n.label}
              </text>
              <text x={12} y={42} className="sub">
                {n.kind === 'concept' ? api.data.concepts.get(n.ref?.id || '')?.status || 'concept' : n.kind}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
