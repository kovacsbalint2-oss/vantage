import { qLabel, type Card, type Concept, type Element } from '@vantage/shared';
import { api } from '../../api';
import { Lines, Rows, Text, rid } from '../../components/kit';
import { openCard } from '../CardDrawer';
import { ElementMocks } from '../Mockups';
import { EditForm, P, Txt } from './shared';

const ROLE = { core: 'core', extension: 'extension', condition: 'precondition' } as const;

export function SolutionView({ k }: { k: Concept }) {
  return (
    <>
      <P t="Long-term vision">
        <Txt v={k.vision} />
      </P>
      <P t="Service elements">
        {k.elements.length ? (
          <div className="els">
            {k.elements.map(e => (
              <article key={e.id} className="el">
                <h4>{e.name}</h4>
                <p>{e.desc}</p>
                <ElementMocks k={k} elId={e.id} />
                <ul>
                  {e.caps.map(x => {
                    const c = api.data.cards.get(x.cardId);
                    return c ? (
                      <li key={x.cardId}>
                        <button type="button" className="linkish" onClick={() => openCard(c.id)}>
                          {c.title}
                        </button>{' '}
                        <span className="tag">{ROLE[x.role]}</span> <span className="hint">{qLabel(c.q)}</span>
                      </li>
                    ) : null;
                  })}
                  {!e.caps.length && <li className="missing">No capability linked.</li>}
                </ul>
              </article>
            ))}
          </div>
        ) : (
          <p className="missing">No service element yet.</p>
        )}
      </P>
      <P t="How it works">
        {k.flow.length ? (
          <ol>
            {k.flow.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ol>
        ) : (
          <p className="missing">No flow yet.</p>
        )}
      </P>
      <P t="What it does not do">
        {k.notDoing.length ? (
          <ul>
            {k.notDoing.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        ) : (
          <p className="missing">Not written yet.</p>
        )}
      </P>
    </>
  );
}

export function SolutionEdit({ k, done }: { k: Concept; done: () => void }) {
  const caps = [...api.data.cards.values()]
    .filter(c => c.kind !== 'moment')
    .sort((x, y) => x.title.localeCompare(y.title));
  return (
    <EditForm
      k={k}
      done={done}
      what="Proposed solution"
      init={{ vision: k.vision, elements: k.elements, flow: k.flow, notDoing: k.notDoing }}
    >
      {(v, set) => (
        <>
          <Text area label="Long-term vision" value={v.vision!} onChange={t => set({ vision: t })} />
          <Rows<Element>
            label="Service elements"
            items={v.elements!}
            onChange={x => set({ elements: x })}
            blank={() => ({ id: rid('e'), name: '', desc: '', caps: [] })}
            render={(e, s) => (
              <>
                <div className="grid2">
                  <Text label="Name" value={e.name} onChange={t => s({ name: t })} />
                  <Text label="Description" value={e.desc} onChange={t => s({ desc: t })} />
                </div>
                <ElementCaps e={e} caps={caps} onChange={c => s({ caps: c })} />
              </>
            )}
          />
          <Lines label="How it works" hint="one step per line" value={v.flow!} onChange={x => set({ flow: x })} />
          <Lines label="What it does not do" value={v.notDoing!} onChange={x => set({ notDoing: x })} />
        </>
      )}
    </EditForm>
  );
}

/** the capabilities that realise a service element, each with its role */
function ElementCaps({ e, caps, onChange }: { e: Element; caps: Card[]; onChange: (c: Element['caps']) => void }) {
  return (
    <div className="caps">
      {e.caps.map((x, i) => (
        <span key={i} className="capr">
          <select
            value={x.cardId}
            onChange={ev => onChange(e.caps.map((y, j) => (j === i ? { ...y, cardId: ev.target.value } : y)))}
            aria-label="Capability"
          >
            {caps.map(c => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          <select
            value={x.role}
            onChange={ev =>
              onChange(e.caps.map((y, j) => (j === i ? { ...y, role: ev.target.value as typeof x.role } : y)))
            }
            aria-label="Role"
          >
            <option value="core">core</option>
            <option value="extension">extension</option>
            <option value="condition">precondition</option>
          </select>
          <button
            type="button"
            className="ib"
            aria-label="Unlink"
            onClick={() => onChange(e.caps.filter((_, j) => j !== i))}
          >
            ✕
          </button>
        </span>
      ))}
      <button
        type="button"
        className="btn sm ghost"
        onClick={() => caps[0] && onChange([...e.caps, { cardId: caps[0].id, role: 'core' }])}
      >
        + Link a capability
      </button>
    </div>
  );
}
