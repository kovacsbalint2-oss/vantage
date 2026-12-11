import { type Concept, type Kpi } from '@vantage/shared';
import { api } from '../../api';
import { Rows, Text } from '../../components/kit';
import { EditForm, P, Txt, cardsOf } from './shared';

export function SummaryView({ k }: { k: Concept }) {
  const s = k.summary;
  const goals = api.data.strategy.get('main')?.goals || [];
  const gs = [
    ...new Set(
      cardsOf(k.id)
        .map(c => c.goal)
        .filter(Boolean),
    ),
  ]
    .map(g => goals.find(x => x.id === g))
    .filter(Boolean);
  return (
    <div className="grid2">
      <P t="Problem">
        <Txt v={s.problem} />
      </P>
      <P t="Goal">
        <Txt v={s.goal} />
      </P>
      <P t="Why now">
        <Txt v={s.why} />
      </P>
      <P t="Value for users">
        <Txt v={s.value} />
      </P>
      <P t="Success measures">
        {k.kpis.length ? (
          <table className="tbl">
            <thead>
              <tr>
                <th>Measure</th>
                <th>What it measures</th>
                <th>Baseline</th>
                <th>Target</th>
              </tr>
            </thead>
            <tbody>
              {k.kpis.map((x, i) => (
                <tr key={i}>
                  <td>{x.name}</td>
                  <td>{x.what}</td>
                  <td>{x.base || '—'}</td>
                  <td>{x.target || <span className="missing">to clarify</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="missing">No measure yet.</p>
        )}
      </P>
      <P t="Strategic goals">
        {gs.length ? (
          <ul>
            {gs.map(g => (
              <li key={g!.id}>
                <b>{g!.id}</b> {g!.title}
              </li>
            ))}
          </ul>
        ) : (
          <p className="missing">None of its roadmap items serves a strategic goal.</p>
        )}
      </P>
    </div>
  );
}

export function SummaryEdit({ k, done }: { k: Concept; done: () => void }) {
  return (
    <EditForm k={k} done={done} what="Executive summary" init={{ title: k.title, summary: k.summary, kpis: k.kpis }}>
      {(v, set) => (
        <>
          <Text label="Title" value={v.title!} onChange={t => set({ title: t })} />
          <Text
            label="Key message"
            hint="one sentence"
            value={v.summary!.pill}
            onChange={t => set({ summary: { ...v.summary!, pill: t } })}
          />
          <div className="grid2">
            <Text
              area
              label="Problem"
              value={v.summary!.problem}
              onChange={t => set({ summary: { ...v.summary!, problem: t } })}
            />
            <Text
              area
              label="Goal"
              value={v.summary!.goal}
              onChange={t => set({ summary: { ...v.summary!, goal: t } })}
            />
            <Text
              area
              label="Why now"
              value={v.summary!.why}
              onChange={t => set({ summary: { ...v.summary!, why: t } })}
            />
            <Text
              area
              label="Value for users"
              value={v.summary!.value}
              onChange={t => set({ summary: { ...v.summary!, value: t } })}
            />
          </div>
          <Rows<Kpi>
            label="Success measures"
            items={v.kpis!}
            onChange={x => set({ kpis: x })}
            blank={() => ({ name: '', what: '', base: '', target: '' })}
            render={(x, s) => (
              <div className="grid4">
                <Text label="Measure" value={x.name} onChange={t => s({ name: t })} />
                <Text label="What it measures" value={x.what} onChange={t => s({ what: t })} />
                <Text label="Baseline" value={x.base} onChange={t => s({ base: t })} />
                <Text
                  label="Target"
                  hint="with source; else leave empty"
                  value={x.target}
                  onChange={t => s({ target: t })}
                />
              </div>
            )}
          />
        </>
      )}
    </EditForm>
  );
}
