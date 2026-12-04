import { useState } from 'react';
import { STATUS, isQ, qIdx, qLabel, qNow, qRange, type Card, type Goal, type Strategy } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { toast, write } from '../ui';
import { Lines, Rows, Text, useBuffer } from '../components/kit';
import { openCard } from './CardDrawer';
import { DeriveBtn } from './AiDrafts';

/** Strategy map: vision on top; one row per goal with its items over the quarters; principles, non-goals and off-strategy work */
export function StrategyView() {
  const a = useApi();
  const s = a.data.strategy.get('main');
  const [edit, setEdit] = useState(false);
  if (!s)
    return (
      <section className="view">
        <h1>Strategy</h1>
        <p className="empty">No strategy recorded.</p>
      </section>
    );
  if (edit) return <StrategyEdit s={s} done={() => setEdit(false)} />;
  return <StrategyMap s={s} onEdit={() => setEdit(true)} />;
}

/** state and actions of StrategyMap */
function useStrategyMapState({ s }: { s: Strategy }) {
  const a = useApi();
  const caps = [...a.data.cards.values()].filter(c => c.kind !== 'moment');
  const moments = [...a.data.cards.values()].filter(c => c.kind === 'moment');
  const qs = (() => {
    const all = caps
      .map(c => c.q)
      .filter(isQ)
      .sort((x, y) => qIdx(x) - qIdx(y));
    const now = qNow();
    return all.length ? qRange(qIdx(all[0]) < qIdx(now) ? all[0] : now, all[all.length - 1]) : [now];
  })();
  const on = caps.length
    ? Math.round((100 * caps.filter(c => s.goals.some(g => g.id === c.goal)).length) / caps.length)
    : 0;
  const off = caps.filter(c => !s.goals.some(g => g.id === c.goal));
  const now = qNow();
  const momOf = (cs: Card[]) => moments.filter(m => m.pair?.type === 'card' && cs.some(c => c.id === m.pair!.id));
  const Row = ({
    title,
    sub,
    cs,
    off: isOff,
  }: {
    title: React.ReactNode;
    sub?: React.ReactNode;
    cs: Card[];
    off?: boolean;
  }) => (
    <div
      className={`smrow${isOff ? ' off' : ''}`}
      style={{ gridTemplateColumns: `260px repeat(${qs.length}, minmax(140px,1fr))` }}
    >
      <div className="smg">
        {title}
        {sub}
      </div>
      {qs.map(q => (
        <div key={q} className={`smc${q === now ? ' now' : ''}`}>
          {cs
            .filter(c => c.q === q)
            .map(c => (
              <button
                key={c.id}
                type="button"
                className={`smchip s-${c.status}`}
                onClick={() => openCard(c.id)}
                title={STATUS.find(x => x.id === c.status)?.label}
              >
                {c.title}
              </button>
            ))}
          {momOf(cs)
            .filter(m => m.q === q)
            .map(m => (
              <button key={m.id} type="button" className="smchip mo" onClick={() => openCard(m.id)}>
                ◆ {m.title}
              </button>
            ))}
        </div>
      ))}
    </div>
  );
  return { s, a, caps, moments, qs, on, off, now, Row };
}
type StrategyMapState = ReturnType<typeof useStrategyMapState>;

/** the strategy map: vision, goals with their items, principles and non-goals */
function StrategyMap({ s, onEdit }: { s: Strategy; onEdit: () => void }) {
  const state = useStrategyMapState({ s });
  const { a, moments, on, off } = state;
  return (
    <section className="view strat">
      <div className="vrow">
        <span className="kick">Strategy</span>
        <span className="sp" />
        {a.canWrite && (
          <button type="button" className="btn sm" onClick={onEdit}>
            Edit strategy
          </button>
        )}
      </div>
      <h1 className="vision">{s.vision || <span className="missing">No vision written yet.</span>}</h1>
      <div className="stats static">
        <span>
          <b>{on}%</b> of roadmap work serves a goal
        </span>
        <span>
          <b>{s.goals.length}</b> goals
        </span>
        <span>
          <b>{moments.length}</b> marketable moments
        </span>
        <span>
          <b>{off.length}</b> off strategy
        </span>
      </div>
      <GoalMatrix state={state} />
      <Principles state={state} />
      <p className="hint legend">
        <span className="smchip s-done">done</span> <span className="smchip s-dev">in development</span>{' '}
        <span className="smchip s-backlog">planned</span> <span className="smchip s-blocked">blocked</span>{' '}
        <span className="smchip mo">◆ marketable moment</span>
      </p>
    </section>
  );
}
function StrategyEdit({ s, done }: { s: Strategy; done: () => void }) {
  const [v, setV, changed, reset] = useBuffer(
    { vision: s.vision, goals: s.goals, principles: s.principles, nonGoals: s.nonGoals },
    'strategy',
  );
  const used = (id: string) => [...api.data.cards.values()].filter(c => c.goal === id).length;
  const save = async () => {
    const removed = s.goals.filter(g => !v.goals.some(x => x.id === g.id) && used(g.id));
    if (
      removed.length &&
      !confirm(`${removed.map(g => g.id).join(', ')} still has roadmap items; they become off strategy. Continue?`)
    )
      return;
    if (await write(f => api.patch<Strategy>('strategy', 'main', v, 'Strategy edited', f))) {
      toast('Strategy saved.');
      done();
    }
  };
  const nextId = () => {
    let i = 1;
    while (v.goals.some(g => g.id === `G${i}`)) i++;
    return `G${i}`;
  };
  return (
    <section className="view">
      <h1>Edit strategy</h1>
      <Text area rows={2} label="Vision" value={v.vision} onChange={t => setV({ ...v, vision: t })} />
      <Rows<Goal>
        label="Strategic goals"
        items={v.goals}
        onChange={g => setV({ ...v, goals: g })}
        blank={() => ({ id: nextId(), title: '', outcome: '', measure: '' })}
        render={(g, set) => (
          <div className="grid2">
            <Text label={`${g.id} — title`} value={g.title} onChange={t => set({ title: t })} />
            <Text label="Outcome" value={g.outcome} onChange={t => set({ outcome: t })} />
            <Text label="Measure" value={g.measure} onChange={t => set({ measure: t })} />
            <div className="grid2">
              <Text label="Target" value={g.target || ''} onChange={t => set({ target: t })} />
              <Text label="By" value={g.by || ''} onChange={t => set({ by: t })} />
            </div>
          </div>
        )}
      />
      <div className="grid2">
        <Lines label="Principles" value={v.principles} onChange={x => setV({ ...v, principles: x })} />
        <Lines label="Not our goals" value={v.nonGoals} onChange={x => setV({ ...v, nonGoals: x })} />
      </div>
      <div className="acts sticky">
        <button
          type="button"
          className="btn ghost"
          onClick={() => {
            if (!changed || confirm('Discard your changes?')) {
              reset();
              done();
            }
          }}
        >
          Cancel
        </button>
        <button type="button" className="btn pri" disabled={!changed} onClick={save}>
          Save
        </button>
      </div>
    </section>
  );
}

/** goals by quarter with their roadmap items */
function GoalMatrix({ state }: { state: StrategyMapState }) {
  const { s, caps, qs, off, now, Row } = state;
  return (
    <div className="smwrap">
      <div className="smrow head" style={{ gridTemplateColumns: `260px repeat(${qs.length}, minmax(140px,1fr))` }}>
        <div className="smg kick">Goal → delivery</div>
        {qs.map(q => (
          <div key={q} className={`smq${q === now ? ' now' : ''}`}>
            {qLabel(q)}
          </div>
        ))}
      </div>
      {s.goals.map(g => {
        const cs = caps.filter(c => c.goal === g.id);
        const done = cs.filter(c => c.status === 'done').length;
        return (
          <Row
            key={g.id}
            cs={cs}
            title={
              <>
                <span className="gnum">{g.id}</span>
                <b>{g.title}</b>
              </>
            }
            sub={
              <>
                <p className="hint">{g.outcome}</p>
                <p className="hint">
                  <b>Measure</b> {g.measure}
                  {g.target ? ` · target ${g.target}` : ''}
                  {g.by ? ` by ${g.by}` : ''}
                </p>
                <div className="bar" role="img" aria-label={`${done} of ${cs.length} done`}>
                  <span style={{ width: `${cs.length ? (100 * done) / cs.length : 0}%` }} />
                </div>
                <p className="hint">
                  {cs.length} items · {done} done
                </p>
                <DeriveBtn g={g} />
              </>
            }
          />
        );
      })}
      {off.length > 0 && (
        <Row
          off
          cs={off}
          title={<b>Off strategy</b>}
          sub={
            <p className="hint">
              Link each to a goal, or keep it as a conscious exception. {off.filter(c => c.exception).length} of{' '}
              {off.length} kept by decision.
            </p>
          }
        />
      )}
    </div>
  );
}

/** principles and non-goals */
function Principles({ state }: { state: StrategyMapState }) {
  const { s } = state;
  return (
    <div className="grid2">
      <div>
        <h3>Principles</h3>
        <ul>
          {s.principles.map(p => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
      <div>
        <h3>Not our goals</h3>
        <ul>
          {s.nonGoals.map(p => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
