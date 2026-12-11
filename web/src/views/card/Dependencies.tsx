import { qLabel, type Card } from '@vantage/shared';
import { openCard } from './open';
import { Section } from './shared';

/** Prerequisites and dependents */
export function DependencySection({
  c,
  ro,
  cards,
  save,
  dependents,
  late,
}: Pick<Section, 'c' | 'ro' | 'cards' | 'save' | 'dependents' | 'late'>) {
  return (
    <section className="dsec">
      <h3>Dependencies</h3>
      {late.length > 0 && (
        <p className="warnline">
          ⚠ A prerequisite is planned in the same or a later quarter:{' '}
          {late.map(x => `${x.title} (${qLabel(x.q)})`).join(', ')}
        </p>
      )}
      <h4>Prerequisites</h4>
      <ul className="deps">
        {c.prereqs
          .map(p => cards.get(p))
          .filter((x): x is Card => !!x)
          .map(p => (
            <li key={p.id}>
              <button type="button" className="linkish" onClick={() => openCard(p.id)}>
                {p.title}
              </button>{' '}
              <span className="hint">{qLabel(p.q)}</span>
              {!ro && (
                <button
                  type="button"
                  className="ib"
                  aria-label={`Remove ${p.title}`}
                  onClick={() =>
                    save({ prereqs: c.prereqs.filter(x => x !== p.id) }, `Prerequisite removed: ${p.title}`)
                  }
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        {!c.prereqs.length && <li className="hint">None.</li>}
      </ul>
      {!ro && (
        <select
          aria-label="Add a prerequisite"
          value=""
          onChange={e =>
            e.target.value &&
            save({ prereqs: [...c.prereqs, e.target.value] }, `Prerequisite added: ${cards.get(e.target.value)?.title}`)
          }
        >
          <option value="">+ Add a prerequisite…</option>
          {[...cards.values()]
            .filter(x => x.id !== c.id && x.kind !== 'moment' && !c.prereqs.includes(x.id) && !x.prereqs.includes(c.id))
            .sort((x, y) => x.title.localeCompare(y.title))
            .map(x => (
              <option key={x.id} value={x.id}>
                {x.title} ({qLabel(x.q)})
              </option>
            ))}
        </select>
      )}
      <h4>Builds on this</h4>
      <ul className="deps">
        {dependents.map(d => (
          <li key={d.id}>
            <button type="button" className="linkish" onClick={() => openCard(d.id)}>
              {d.title}
            </button>{' '}
            <span className="hint">{qLabel(d.q)}</span>
          </li>
        ))}
        {!dependents.length && <li className="hint">None.</li>}
      </ul>
    </section>
  );
}
