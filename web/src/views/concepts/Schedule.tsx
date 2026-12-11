import { STATUS, deliverablePeriod, qIdx, qLabel, qNow, type Concept, type Deliverable } from '@vantage/shared';
import { useApi } from '../../useApi';
import { Rows, Text, rid } from '../../components/kit';
import { openCard } from '../CardDrawer';
import { ConceptListState } from './List';
import { bindCaps, newCapability, shiftDeliverable } from './ScheduleActions';
import { DTYPE, EditForm, P, cardsOf, conceptLink } from './shared';

/** state and actions of ScheduleView */
function useScheduleViewState({ k }: { k: Concept }) {
  const a = useApi();
  const ro = !a.canWrite;
  const cs = cardsOf(k.id);
  const ids = new Set(k.deliverables.map(d => d.id));
  const unbound = cs.filter(c => !c.deliverables.some(d => ids.has(d)));
  const allD = new Set([...a.data.concepts.values()].flatMap(x => x.deliverables.map(d => d.id)));
  const broken = cs.filter(c => c.deliverables.some(d => !allD.has(d)));
  const qs = [...new Set(cs.map(c => c.q))].sort((x, y) => qIdx(x) - qIdx(y));
  const lanes = [...a.data.lanes.values()]
    .filter(l => cs.some(c => c.lanes.includes(l.id)))
    .sort((x, y) => x.order - y.order);
  return { k, a, ro, cs, unbound, broken, qs, lanes };
}

type ScheduleViewState = ReturnType<typeof useScheduleViewState>;

export function ScheduleView({ k }: { k: Concept }) {
  const state = useScheduleViewState({ k });
  const { unbound, broken } = state;
  return (
    <>
      <ScheduleFlow state={state} />
      {(unbound.length > 0 || broken.length > 0) && (
        <div className="note">
          <b>Capabilities not bound to a deliverable</b>
          <ul>
            {unbound.map(c => (
              <li key={c.id}>
                <button type="button" className="linkish" onClick={() => openCard(c.id)}>
                  {c.title}
                </button>
              </li>
            ))}
            {broken.map(c => (
              <li key={c.id}>
                <button type="button" className="linkish" onClick={() => openCard(c.id)}>
                  {c.title}
                </button>{' '}
                — bound to a deliverable that no longer exists
              </li>
            ))}
          </ul>
        </div>
      )}
      <ScheduleItems state={state} />
    </>
  );
}

export function ScheduleEdit({ k, done }: { k: Concept; done: () => void }) {
  return (
    <EditForm k={k} done={done} what="Schedule" init={{ deliverables: k.deliverables }}>
      {(v, set) => (
        <Rows<Deliverable>
          label="Deliverables"
          items={v.deliverables!}
          onChange={x => set({ deliverables: x })}
          blank={() => ({ id: rid('d'), name: '', type: '', content: '', exit: '', deps: '' })}
          render={(d, s) => (
            <>
              <div className="grid2">
                <Text label="Name" hint="what it creates" value={d.name} onChange={t => s({ name: t })} />
                <label className="field">
                  Type
                  <select value={d.type} onChange={e => s({ type: e.target.value as Deliverable['type'] })}>
                    <option value="">— choose —</option>
                    {Object.entries(DTYPE).map(([x, l]) => (
                      <option key={x} value={x}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <Text area label="Content" value={d.content} onChange={t => s({ content: t })} />
              <div className="grid2">
                <Text label="Exit criterion" value={d.exit} onChange={t => s({ exit: t })} />
                <Text label="Depends on" value={d.deps} onChange={t => s({ deps: t })} />
              </div>
              <label className="field">
                Planned quarter{' '}
                <span className="hint">
                  used only while no capability is bound; then the period comes from the capabilities
                </span>
                <input
                  value={d.plannedQ || ''}
                  placeholder={qNow()}
                  onChange={e => s({ plannedQ: e.target.value.trim() || undefined })}
                />
              </label>
            </>
          )}
        />
      )}
    </EditForm>
  );
}

/** deliverables in order, with their computed periods */
function ScheduleFlow({ state }: { state: ScheduleViewState }) {
  const { k, a, ro } = state;
  return (
    <div className="flowd">
      {k.deliverables.map((d, i) => {
        const p = deliverablePeriod(a.data.cards.values(), d.id, d.plannedQ);
        return (
          <article key={d.id} className={`deliv t-${d.type || 'none'}`}>
            <span className="kick">
              {p.from ? (p.from === p.to ? qLabel(p.from) : `${qLabel(p.from)} – ${qLabel(p.to!)}`) : 'no period'}
              {p.planned && p.from ? ' · planned' : ''}
            </span>
            <h4>
              {i + 1}. {d.name}
            </h4>
            {d.type && <span className="tag">{DTYPE[d.type]}</span>}
            <p>{d.content}</p>
            <p className="hint">
              Done when: {d.exit || <span className="missing">to clarify</span>}
              {d.deps ? ` · depends on: ${d.deps}` : ''}
            </p>
            <ul className="dcaps">
              {p.cards.map(c => (
                <li key={c.id}>
                  <button type="button" className="linkish" onClick={() => openCard(c.id)}>
                    {c.title}
                  </button>{' '}
                  <span className="hint">{qLabel(c.q)}</span>
                </li>
              ))}
            </ul>
            {!ro && (
              <div className="vrow">
                <button type="button" className="btn sm" onClick={() => bindCaps(k, d)}>
                  Capabilities…
                </button>
                <button
                  type="button"
                  className="btn sm"
                  disabled={!p.cards.length}
                  onClick={() => shiftDeliverable(k, d)}
                >
                  Shift…
                </button>
                <button type="button" className="btn sm ghost" onClick={() => newCapability(k, d.id)}>
                  + New capability
                </button>
              </div>
            )}
          </article>
        );
      })}
      {!k.deliverables.length && <p className="missing">No deliverable yet. Add them with Edit.</p>}
    </div>
  );
}

/** the concept’s roadmap items */
function ScheduleItems({ state }: { state: ScheduleViewState }) {
  const { cs, qs, lanes } = state;
  return (
    <P t="The concept’s capabilities on the roadmap">
      {cs.length ? (
        <div className="tw">
          <table className="tbl mini">
            <thead>
              <tr>
                <th>Lane</th>
                {qs.map(q => (
                  <th key={q}>{qLabel(q)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lanes.map(l => (
                <tr key={l.id}>
                  <th>{l.name}</th>
                  {qs.map(q => (
                    <td key={q}>
                      {cs
                        .filter(c => c.q === q && c.lanes[0] === l.id)
                        .map(c => (
                          <button
                            key={c.id}
                            type="button"
                            className={`chip s-${c.status}`}
                            onClick={() => openCard(c.id)}
                          >
                            {c.title}
                          </button>
                        ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="missing">No roadmap item yet.</p>
      )}
    </P>
  );
}

/** one group of concept cards */
export function ConceptGroup({ state, g, cs }: { state: ConceptListState; g: string; cs: Concept[] }) {
  const { a, by, list, swap } = state;
  return (
    <section key={g} className="cgroup">
      <h2>
        {g} <span className="hint">{cs.length}</span>
      </h2>
      <div className="clist">
        {cs.map(k => {
          const cs2 = cardsOf(k.id);
          const i = list.indexOf(k);
          return (
            <article key={k.id} className="ccard">
              <div className="vrow">
                <span className={`cst s-${k.status}`}>{k.status}</span>
                {by === 'priority' && a.canWrite && (
                  <span className="prio">
                    <span className="hint">#{i + 1}</span>
                    <button
                      type="button"
                      className="ib"
                      aria-label="Higher priority"
                      disabled={!i}
                      onClick={() => swap(i, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="ib"
                      aria-label="Lower priority"
                      disabled={i === list.length - 1}
                      onClick={() => swap(i, 1)}
                    >
                      ↓
                    </button>
                  </span>
                )}
              </div>
              <h3>
                <a href={conceptLink(k.id)}>{k.title}</a>
              </h3>
              <p>{k.summary.pill || <span className="hint">No summary yet.</span>}</p>
              <p className="hint">
                {cs2.length} roadmap item(s)
                {cs2.length
                  ? ` · ${STATUS.filter(s => cs2.some(c => c.status === s.id))
                      .map(s => `${cs2.filter(c => c.status === s.id).length} ${s.label.toLowerCase()}`)
                      .join(', ')}`
                  : ''}
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}
