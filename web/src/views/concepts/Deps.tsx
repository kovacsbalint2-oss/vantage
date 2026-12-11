import { type Concept, type Decision } from '@vantage/shared';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { write } from '../../ui';
import { Lines, Rows, Text, rid } from '../../components/kit';
import { openDecision } from '../Decisions';
import { DecisionPoints, DepsDetails } from './OnePager';
import { EditForm, LEGAL } from './shared';

export function FollowView({ k }: { k: Concept }) {
  return (
    <>
      <p className="hint">Later extensions that build on this service — potential, not commitments.</p>
      {k.followOns.length ? (
        <div className="els">
          {k.followOns.map(f => (
            <article key={f.id} className="el">
              <h4>{f.title}</h4>
              <p>{f.desc}</p>
              <p className="hint">
                Value: {f.value || '—'} · Needs: {f.prereq || '—'}
              </p>
            </article>
          ))}
        </div>
      ) : (
        <p className="missing">None yet.</p>
      )}
    </>
  );
}

export function FollowEdit({ k, done }: { k: Concept; done: () => void }) {
  return (
    <EditForm k={k} done={done} what="Follow-on solutions" init={{ followOns: k.followOns }}>
      {(v, set) => (
        <Rows
          label="Follow-on solutions"
          items={v.followOns!}
          onChange={x => set({ followOns: x })}
          blank={() => ({ id: rid('f'), title: '', desc: '', value: '', prereq: '' })}
          render={(f, s) => (
            <div className="grid2">
              <Text label="Title" value={f.title} onChange={t => s({ title: t })} />
              <Text label="Needs" value={f.prereq} onChange={t => s({ prereq: t })} />
              <Text area label="Description" value={f.desc} onChange={t => s({ desc: t })} />
              <Text area label="Value" value={f.value} onChange={t => s({ value: t })} />
            </div>
          )}
        />
      )}
    </EditForm>
  );
}

/** state and actions of DepsView */
function useDepsViewState({ k }: { k: Concept }) {
  const a = useApi();
  const decs = [...a.data.decisions.values()].filter(d => d.concepts.includes(k.id));
  const add = async () => {
    const r = await write(() =>
      api.create<Decision>(
        'decisions',
        {
          title: 'New decision',
          subject: '',
          rationale: '',
          status: 'Planned',
          maker: '',
          preparer: '',
          proposal: '',
          want: '',
          consequence: '',
          mitigation: '',
          impact: '',
          legal: '',
          concepts: [k.id],
          cards: [],
          goals: [],
        },
        `Decision point for “${k.title}”`,
      ),
    );
    if (r) openDecision(r.id);
  };
  const toggleQ = (i: number) =>
    write(f =>
      api.patch<Concept>(
        'concepts',
        k.id,
        {
          questions: k.questions.map((q, j) =>
            j === i ? { ...q, state: q.state === 'open' ? 'answered' : 'open' } : q,
          ),
        },
        'Question state changed',
        f,
      ),
    );
  return { k, a, decs, add, toggleQ };
}

export type DepsViewState = ReturnType<typeof useDepsViewState>;

export function DepsView({ k }: { k: Concept }) {
  const state = useDepsViewState({ k });
  return (
    <>
      <DecisionPoints state={state} />
      <DepsDetails state={state} />
    </>
  );
}

export function DepsEdit({ k, done }: { k: Concept; done: () => void }) {
  return (
    <EditForm
      k={k}
      done={done}
      what="Dependencies and legal"
      init={{ questions: k.questions, external: k.external, legal: k.legal }}
    >
      {(v, set) => (
        <>
          <Rows
            label="Questions"
            items={v.questions!}
            onChange={x => set({ questions: x })}
            blank={() => ({ id: rid('q'), q: '', impact: '', decision: '', state: 'open' as const })}
            render={(q, s) => (
              <div className="grid2">
                <Text label="Question to decide" value={q.q} onChange={t => s({ q: t })} />
                <Text label="Impact" value={q.impact} onChange={t => s({ impact: t })} />
                <Text
                  label="Decision made"
                  hint="closes the question"
                  value={q.decision}
                  onChange={t => s({ decision: t, state: t ? 'answered' : q.state })}
                />
                <label className="field">
                  State
                  <select value={q.state} onChange={e => s({ state: e.target.value as 'open' | 'answered' })}>
                    <option value="open">Open</option>
                    <option value="answered">Answered</option>
                  </select>
                </label>
              </div>
            )}
          />
          <Lines label="External dependencies" value={v.external!} onChange={x => set({ external: x })} />
          <label className="field">
            Legal readiness
            <select
              value={v.legal!.state}
              onChange={e => set({ legal: { ...v.legal!, state: e.target.value as Concept['legal']['state'] } })}
            >
              {Object.entries(LEGAL).map(([x, l]) => (
                <option key={x} value={x}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <Text
            area
            label="Legal context"
            value={v.legal!.notes}
            onChange={t => set({ legal: { ...v.legal!, notes: t } })}
          />
        </>
      )}
    </EditForm>
  );
}
