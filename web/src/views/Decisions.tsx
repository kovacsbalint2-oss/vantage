import { useState } from 'react';
import { decisionCleanup, type Decision } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { write } from '../ui';
import { Tabs } from '../components/kit';
import { DecisionPanel } from './decisions/Panel';
import { Questions } from './decisions/Questions';
import { CleanupNotice, DecRoad } from './decisions/Road';
import { DecTable } from './decisions/Table';
import { openDecision } from './decisions/open';

type T = 'road' | 'questions' | 'table';

/** state and actions of DecisionsView */
function useDecisionsViewState() {
  const a = useApi();
  const [tab, setTab] = useState<T>('road');
  const decs = [...a.data.decisions.values()];
  const clean = decisionCleanup(decs, a.data.cards, a.data.concepts);
  const add = async () => {
    const r = await write(() =>
      api.create<Decision>('decisions', {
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
        concepts: [],
        cards: [],
        goals: [],
      }),
    );
    if (r) openDecision(r.id);
  };
  return { a, tab, setTab, clean, add };
}

export type DecisionsViewState = ReturnType<typeof useDecisionsViewState>;

export function DecisionsView() {
  const state = useDecisionsViewState();
  const { a, tab, setTab, add } = state;
  return (
    <section className="view">
      <header className="vrow">
        <h1>Decisions</h1>
        <span className="sp" />
        {a.canWrite && (
          <button type="button" className="btn sm pri" onClick={add}>
            + Decision
          </button>
        )}
      </header>
      <CleanupNotice state={state} />
      <Tabs<T>
        tabs={[
          ['road', 'Decision roadmap'],
          ['questions', 'Questions to decide'],
          ['table', 'All decisions'],
        ]}
        cur={tab}
        onPick={setTab}
        label="Decision views"
      />
      {tab === 'road' && <DecRoad />}
      {tab === 'questions' && <Questions />}
      {tab === 'table' && <DecTable />}
      <DecisionPanel />
    </section>
  );
}
export { openDecision } from './decisions/open';
export { DecisionPanel } from './decisions/Panel';
