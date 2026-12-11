import { STATUS, qLabel, type Card } from '@vantage/shared';
import { openModal } from '../../ui';
import { ReasonForm, moveCard } from '../Roadmap';
import { OffStrategy } from '../CardExtras';
import { Field, Section } from './shared';

/** Quarter, status and strategic goal */
export function PlanningRow({
  c,
  ro,
  save,
  quarters,
  moment,
}: Pick<Section, 'c' | 'ro' | 'save' | 'quarters' | 'moment'>) {
  return (
    <div className="row">
      <label className="field">
        Quarter
        <select value={c.q} disabled={ro} onChange={e => moveCard(c, e.target.value, c.lanes)}>
          {quarters.map(q => (
            <option key={q} value={q}>
              {qLabel(q)}
            </option>
          ))}
        </select>
      </label>
      {!moment && (
        <label className="field">
          Status
          <select
            value={c.status}
            disabled={ro}
            onChange={async e => {
              const s = e.target.value as Card['status'];
              if (s === 'blocked') {
                const r = await openModal<string>(close => <ReasonForm title="Why is it blocked?" onDone={close} />);
                if (r) save({ status: s, blockedReason: r }, r);
              } else save({ status: s });
            }}
          >
            {STATUS.map(s => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/** Fields of a marketable moment */
export function MomentFields({ c, ro, save, cards, a }: Pick<Section, 'c' | 'ro' | 'save' | 'cards' | 'a'>) {
  return (
    <>
      <Field
        id="cd-out"
        label="What do we achieve?"
        hint="one sentence"
        value={c.outcome || ''}
        ro={ro}
        onSave={val => save({ outcome: val as string })}
      />
      <label className="field">
        Moves together with
        <select
          value={c.pair ? `${c.pair.type}:${c.pair.id}` : ''}
          disabled={ro}
          onChange={e => {
            const [t, i] = e.target.value.split(':');
            save({ pair: i ? { type: t as 'card' | 'concept', id: i } : undefined });
          }}
        >
          <option value="">— nothing —</option>
          <optgroup label="Capabilities">
            {[...cards.values()]
              .filter(x => x.kind !== 'moment')
              .map(x => (
                <option key={x.id} value={`card:${x.id}`}>
                  {x.title}
                </option>
              ))}
          </optgroup>
          <optgroup label="Concepts">
            {[...a.data.concepts.values()].map(x => (
              <option key={x.id} value={`concept:${x.id}`}>
                {x.title}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
    </>
  );
}

/** Lanes, kind and delivery fields of a capability or improvement */
export function CapabilityFields({
  c,
  ro,
  strat,
  save,
  lanes,
  a,
}: Pick<Section, 'c' | 'ro' | 'strat' | 'save' | 'lanes' | 'a'>) {
  return (
    <>
      <LanePicker c={c} ro={ro} save={save} lanes={lanes} />
      <div className="row">
        <label className="field">
          Strategic goal
          <select value={c.goal || ''} disabled={ro} onChange={e => save({ goal: e.target.value })}>
            <option value="">— off strategy —</option>
            {strat?.goals.map(g => (
              <option key={g.id} value={g.id}>
                {g.id} — {g.title}
              </option>
            ))}
          </select>
        </label>
        <OffStrategy c={c} />
        <label className="field">
          Concept
          <select
            value={c.concepts[0] || ''}
            disabled={ro}
            onChange={e =>
              save({
                concepts: e.target.value ? [e.target.value, ...c.concepts.filter(x => x !== e.target.value)] : [],
              })
            }
          >
            <option value="">— none —</option>
            {[...a.data.concepts.values()].map(k => (
              <option key={k.id} value={k.id}>
                {k.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      {a.me.role === 'admin' && (
        <label className="chk">
          <input
            type="checkbox"
            checked={!!c.expedited}
            onChange={e =>
              save({ expedited: e.target.checked }, e.target.checked ? 'Marked expedited' : 'Expedited mark removed')
            }
          />{' '}
          Expedited (also shown in the Expedited lane)
        </label>
      )}
    </>
  );
}

/** the lanes the item runs in */
function LanePicker({ c, ro, save, lanes }: Pick<Section, 'c' | 'ro' | 'save' | 'lanes'>) {
  return (
    <fieldset className="field">
      <legend>
        Lanes <span className="hint">the first is the primary; one card, shown in each lane</span>
      </legend>
      <div className="checks">
        {lanes.map(l => (
          <label key={l.id}>
            <input
              type="checkbox"
              disabled={ro}
              checked={c.lanes.includes(l.id)}
              onChange={e => save({ lanes: e.target.checked ? [...c.lanes, l.id] : c.lanes.filter(x => x !== l.id) })}
            />{' '}
            {l.name}
            {c.lanes[0] === l.id ? ' (primary)' : ''}
            {c.lanes.includes(l.id) && c.lanes[0] !== l.id && !ro ? (
              <button
                type="button"
                className="linkish"
                onClick={e => {
                  e.preventDefault();
                  save({ lanes: [l.id, ...c.lanes.filter(x => x !== l.id)] });
                }}
              >
                {' '}
                make primary
              </button>
            ) : null}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
