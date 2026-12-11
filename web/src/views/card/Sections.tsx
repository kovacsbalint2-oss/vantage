import { type Card } from '@vantage/shared';
import { api } from '../../api';
import { openModal } from '../../ui';
import { ReasonForm } from '../Roadmap';
import { AiFieldBtn } from '../CardAi';
import { Field, Section } from './shared';

/** Capability specification */
export function SpecSection({ c, ro, spec }: Pick<Section, 'c' | 'ro' | 'spec'>) {
  return (
    <section className="dsec">
      <h3>Capability specification</h3>
      <Field
        id="cd-goal"
        label="Goal"
        area
        value={c.spec.goal}
        ro={ro}
        onSave={spec('goal')}
        ai={<AiFieldBtn c={c} path="spec.goal" label="Goal" />}
      />
      <Field
        id="cd-why"
        label="Why are we doing this?"
        area
        value={c.spec.why}
        ro={ro}
        onSave={spec('why')}
        ai={<AiFieldBtn c={c} path="spec.why" label="Why are we doing this?" />}
      />
      <Field
        id="cd-who"
        label="Who is it for?"
        value={c.spec.who}
        ro={ro}
        onSave={spec('who')}
        ai={<AiFieldBtn c={c} path="spec.who" label="Who is it for?" />}
      />
      <Field
        id="cd-scope"
        label="Scope"
        hint="one item per line"
        list
        value={c.spec.scope}
        ro={ro}
        onSave={spec('scope')}
        ai={<AiFieldBtn c={c} path="spec.scope" label="Scope" />}
      />
      <Field
        id="cd-ac"
        label="Acceptance criteria"
        hint="one per line, testable"
        list
        value={c.spec.ac}
        ro={ro}
        onSave={spec('ac')}
        ai={<AiFieldBtn c={c} path="spec.ac" label="Acceptance criteria" />}
      />
      <Field
        id="cd-succ"
        label="Success criteria"
        hint="one per line"
        list
        value={c.spec.success}
        ro={ro}
        onSave={spec('success')}
        ai={<AiFieldBtn c={c} path="spec.success" label="Success criteria" />}
      />
      <Field
        id="cd-out2"
        label="Out of scope / to clarify"
        hint="one per line"
        list
        value={c.spec.out}
        ro={ro}
        onSave={spec('out')}
        ai={<AiFieldBtn c={c} path="spec.out" label="Out of scope / to clarify" />}
      />
      <Field id="cd-notes" label="Notes and links" area value={c.spec.notes} ro={ro} onSave={spec('notes')} />
    </section>
  );
}

/** Legal readiness */
export function LegalSection({ c, ro, save, legal }: Pick<Section, 'c' | 'ro' | 'save' | 'legal'>) {
  return (
    <section className="dsec">
      <h3>Legal readiness</h3>
      <label className="field">
        Status
        <select
          value={c.legal.state}
          disabled={ro}
          onChange={e => save({ legal: { ...c.legal, state: e.target.value as Card['legal']['state'] } })}
        >
          <option value="">not rated</option>
          <option value="red">Red — blocking issue</option>
          <option value="yellow">Yellow — in progress, open questions</option>
          <option value="green">Green — fine for this stage</option>
        </select>
      </label>
      <Field
        id="cd-lch"
        label="Legislative changes needed"
        area
        value={c.legal.changes}
        ro={ro}
        onSave={legal('changes')}
      />
      <Field id="cd-lta" label="Remaining legal tasks" area value={c.legal.tasks} ro={ro} onSave={legal('tasks')} />
      <div className="row">
        <Field id="cd-low" label="Owner" value={c.legal.owner} ro={ro} onSave={legal('owner')} />
        <Field id="cd-ldu" label="Target date" value={c.legal.due} ro={ro} onSave={legal('due')} />
      </div>
      <Field id="cd-lnx" label="Next step" value={c.legal.next} ro={ro} onSave={legal('next')} />
    </section>
  );
}

/** Review flag */
export function ReviewSection({ c, ro, save }: Pick<Section, 'c' | 'ro' | 'save'>) {
  return (
    <section className="dsec">
      <h3>Review</h3>
      {c.review?.flagged ? (
        <p className="warnline">To review{c.review.reason ? `: ${c.review.reason}` : ''}</p>
      ) : c.review?.by ? (
        <p className="hint">
          Reviewed by {c.review.by}, {new Date(c.review.at || '').toLocaleDateString('en-GB')}
        </p>
      ) : (
        <p className="hint">Not flagged.</p>
      )}
      {!ro &&
        (c.review?.flagged ? (
          <button
            type="button"
            className="btn sm"
            onClick={() =>
              save({ review: { flagged: false, by: api.name, at: new Date().toISOString() } }, 'Reviewed, can stay')
            }
          >
            ✓ Reviewed, can stay
          </button>
        ) : (
          <button
            type="button"
            className="btn sm ghost"
            onClick={async () => {
              const r = await openModal<string>(close => <ReasonForm title="Flag for review" onDone={close} />);
              if (r) save({ review: { flagged: true, reason: r } }, r);
            }}
          >
            Flag for review
          </button>
        ))}
    </section>
  );
}

/** Change history of the item */
export function HistorySection({ log, showLog }: Pick<Section, 'log' | 'showLog'>) {
  return (
    <section className="dsec">
      <h3>History</h3>
      {log ? (
        <ul className="hist">
          {log.map(e => (
            <li key={e.id}>
              <span className="hint">
                {new Date(e.at).toLocaleString('en-GB')} · {e.by}
              </span>{' '}
              {e.action}
              {e.changes ? `: ${e.changes.map(x => x.field).join(', ')}` : ''}
              {e.reason ? ` — ${e.reason}` : ''}
            </li>
          ))}
          {!log.length && <li className="hint">No entries.</li>}
        </ul>
      ) : (
        <button type="button" className="btn sm ghost" onClick={showLog}>
          Show history
        </button>
      )}
    </section>
  );
}
