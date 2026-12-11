import { CONCEPT_STATUS, STATUS, type Concept, type Collection } from '@vantage/shared';
import { api } from '../../api';
import { openModal, toast, write } from '../../ui';
import { newCapability } from './ScheduleActions';
import { cardsOf, toClarify } from './shared';

/** title, status, counts and actions of a concept */
export function ConceptHeader({ k, ro }: { k: Concept; ro: boolean }) {
  const cs = cardsOf(k.id);
  const clar = toClarify(k);
  const openQ = k.questions.filter(q => q.state === 'open').length;
  const setStatus = (s: Concept['status']) =>
    write(f =>
      api.patch<Concept>(
        'concepts',
        k.id,
        { status: s, statusBy: api.name, statusAt: new Date().toISOString() },
        `Status → ${s}`,
        f,
      ),
    );
  return (
    <header className="chead">
      <span className="kick">Service concept</span>
      <h1>{k.title}</h1>
      {k.summary.pill && <p className="pill">{k.summary.pill}</p>}
      <div className="cbadges">
        <label className="cstsel">
          Concept
          <select value={k.status} disabled={ro} onChange={e => setStatus(e.target.value as Concept['status'])}>
            {CONCEPT_STATUS.map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {k.statusBy && (
          <span className="hint">
            set by {k.statusBy}, {new Date(k.statusAt || '').toLocaleDateString('en-GB')}
          </span>
        )}
        <a className="btn sm ghost" href={`/api/export/concepts?ids=${encodeURIComponent(k.id)}`} download>
          Export HTML
        </a>
        <span className="tag">
          Development:{' '}
          {STATUS.filter(s => cs.some(c => c.status === s.id))
            .map(s => `${s.label} ${cs.filter(c => c.status === s.id).length}`)
            .join(' · ') || 'no items'}
        </span>
        <button type="button" className={`tag${clar.length ? ' warn' : ''}`} onClick={() => showToClarify(clar)}>
          To clarify: {clar.length}
        </button>
        <span className="tag">Open questions: {openQ}</span>
        <span className="sp" />
        <button type="button" className="btn sm ghost" onClick={copyPageLink}>
          Share link
        </button>
        <button type="button" className="btn sm ghost" onClick={() => showVersions(k)}>
          Earlier versions
        </button>
        {!ro && (
          <button type="button" className="btn sm danger" onClick={() => deleteConcept(k)}>
            Delete
          </button>
        )}
      </div>
      {k.status === 'Accepted' && !ro && (
        <p className="hint">Accepted concept: every change creates a new version you can restore.</p>
      )}
    </header>
  );
}

async function showVersions(k: Concept) {
  const vs = await api.req<(Concept & { rev: number })[]>('GET', `/api/versions/concepts/${k.id}`);
  await openModal(
    close => (
      <div>
        <h3>Earlier versions of “{k.title}”</h3>
        <p className="hint">Restoring creates a new version; nothing is lost.</p>
        <ul className="trash">
          {vs.map(v => (
            <li key={v.rev}>
              <b>v{v.rev}</b>{' '}
              <span className="hint">
                {new Date(v.updatedAt).toLocaleString('en-GB')} · {v.updatedBy} · {v.status}
              </span>
              {api.canWrite && (
                <button
                  type="button"
                  className="btn sm"
                  onClick={async () => {
                    const r = await write(() => api.req('POST', `/api/versions/concepts/${k.id}/${v.rev}/restore`));
                    if (r) {
                      await api.poll();
                      toast(`Version ${v.rev} restored.`);
                      close();
                    }
                  }}
                >
                  Restore
                </button>
              )}
            </li>
          ))}
          {!vs.length && <li className="hint">No earlier version.</li>}
        </ul>
        <div className="acts">
          <button className="btn pri" onClick={() => close()}>
            Close
          </button>
        </div>
      </div>
    ),
    true,
  );
}

/** everything that points at a concept and has to let go of it when the concept is deleted */
function conceptLinks(k: Concept) {
  const cards = [...api.data.cards.values()];
  const g = api.data.graph.get('main');
  return {
    cs: cards.filter(c => c.concepts.includes(k.id)),
    ds: [...api.data.decisions.values()].filter(d => d.concepts.includes(k.id)),
    ms: cards.filter(c => c.pair?.type === 'concept' && c.pair.id === k.id),
    g,
    nodes: g ? g.nodes.filter(n => n.ref?.type === 'concept' && n.ref.id === k.id) : [],
  };
}

type Links = ReturnType<typeof conceptLinks>;

/** one batch that detaches items, decisions, paired moments and map nodes from the concept */
function detachOps(k: Concept, { cs, ds, ms, g, nodes }: Links, delCards: boolean) {
  const reason = `Concept “${k.title}” deleted`;
  const ops: { col: Collection; id: string; set: Record<string, unknown>; reason: string }[] = [
    ...(delCards ? [] : cs).map(c => ({
      col: 'cards' as const,
      id: c.id,
      set: { concepts: c.concepts.filter(x => x !== k.id) },
      reason,
    })),
    ...ds.map(d => ({
      col: 'decisions' as const,
      id: d.id,
      set: { concepts: d.concepts.filter(x => x !== k.id) },
      reason,
    })),
    ...ms.map(m => ({ col: 'cards' as const, id: m.id, set: { pair: null }, reason })),
  ];
  if (g && nodes.length)
    ops.push({
      col: 'graph',
      id: 'main',
      set: {
        nodes: g.nodes.filter(n => !nodes.includes(n)),
        edges: g.edges.filter(e => !nodes.some(n => n.id === e.a || n.id === e.b)),
      },
      reason,
    });
  return ops;
}

/** deletes a concept after showing what it is linked to; everything goes to the trash */
async function deleteConcept(k: Concept) {
  const links = conceptLinks(k);
  const r = await openModal<{ delCards: boolean; reason: string }>(close => (
    <DeleteConceptForm k={k} links={links} onDone={close} />
  ));
  if (!r) return;
  const ok = await write(async () => {
    const ops = detachOps(k, links, r.delCards);
    if (ops.length) await api.batch(ops);
    if (r.delCards) for (const c of links.cs) await api.remove('cards', c.id, `Concept “${k.title}” deleted`);
    await api.remove('concepts', k.id, r.reason);
    return true;
  }, 'deleting');
  if (ok) {
    location.hash = '#/concepts';
    toast('Moved to the trash.');
  }
}

function DeleteConceptForm({
  k,
  links: { cs, ds, ms, nodes },
  onDone: close,
}: {
  k: Concept;
  links: Links;
  onDone: (v?: { delCards: boolean; reason: string }) => void;
}) {
  return (
    <form
      onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        close({ delCards: f.get('dc') === 'on', reason: String(f.get('r')).trim() });
      }}
    >
      <h3>Delete “{k.title}”?</h3>
      <p>The concept goes to the trash and can be restored. What happens with the linked items:</p>
      <ul>
        <li>
          {cs.length} roadmap item(s): detached (stay on the roadmap)
          {cs.length > 0 && (
            <label className="chk">
              <input type="checkbox" name="dc" /> delete them too (to the trash)
            </label>
          )}
        </li>
        <li>{ds.length} decision(s): detached</li>
        <li>{ms.length} marketable moment(s) paired with it: unpaired</li>
        <li>{nodes.length} node(s) on the dependency map: removed</li>
      </ul>
      <label className="field">
        Reason
        <textarea name="r" required rows={2} />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button className="btn danger">Delete</button>
      </div>
    </form>
  );
}
export { newCapability };

/** what the concept still misses, as a list */
function showToClarify(clar: string[]) {
  return openModal(close => (
    <div>
      <h3>To clarify ({clar.length})</h3>
      <ul>
        {clar.map(x => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      {!clar.length && <p>Nothing missing.</p>}
      <div className="acts">
        <button className="btn pri" onClick={() => close()}>
          Close
        </button>
      </div>
    </div>
  ));
}

function copyPageLink() {
  navigator.clipboard?.writeText(location.href).then(
    () => toast('Link copied.'),
    () => toast(location.href),
  );
}
