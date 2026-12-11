import { useEffect, useState, type ReactElement } from 'react';
import { type Concept } from '@vantage/shared';
import { useApi } from '../../useApi';
import { confirmLeave } from '../../ui';
import { Tabs } from '../../components/kit';
import { OnePagerPanel } from '../OnePagerPanel';
import { DepsEdit, DepsView, FollowEdit, FollowView } from './Deps';
import { ConceptHeader } from './Header';
import { OnePager } from './OnePager';
import { ScheduleEdit, ScheduleView } from './Schedule';
import { SolutionEdit, SolutionView } from './Solution';
import { SummaryEdit, SummaryView } from './Summary';

type TabK = 'summary' | 'solution' | 'schedule' | 'followons' | 'deps' | 'onepager';

const TABS: [TabK, string][] = [
  ['summary', 'Executive summary'],
  ['solution', 'Proposed solution'],
  ['schedule', 'Schedule'],
  ['followons', 'Follow-on solutions'],
  ['deps', 'Dependencies and legal'],
  ['onepager', 'One-pager'],
];

export function ConceptPage({ id }: { id: string }) {
  const a = useApi();
  const k = a.data.concepts.get(id);
  const [tab, setTab] = useState<TabK>('summary');
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    setEdit(false);
  }, [id, tab]);
  if (!k)
    return (
      <section className="view">
        <p>
          <a href="#/concepts">← Concepts</a>
        </p>
        <p>This concept does not exist (any more). Deleted concepts can be restored from the Trash.</p>
      </section>
    );
  const ro = !a.canWrite;
  const pick = (t: TabK) => {
    if (edit && !confirmLeave()) return;
    setTab(t);
  };
  return (
    <section className="view concept">
      <p>
        <a href="#/concepts">← Concepts</a>
      </p>
      <ConceptHeader k={k} ro={ro} />
      <Tabs tabs={TABS} cur={tab} onPick={pick} label="Concept parts" />
      <div className="tabp" role="tabpanel">
        {!ro && tab !== 'onepager' && !edit && (
          <button type="button" className="btn sm edit" onClick={() => setEdit(true)}>
            Edit
          </button>
        )}
        <TabContent k={k} tab={tab} edit={edit} done={() => setEdit(false)} />
      </div>
    </section>
  );
}

type Part = (p: { k: Concept }) => ReactElement;

type PartEdit = (p: { k: Concept; done: () => void }) => ReactElement;

/** the view and the edit form of each tab */
const PARTS: Record<Exclude<TabK, 'onepager'>, [Part, PartEdit]> = {
  summary: [SummaryView, SummaryEdit],
  solution: [SolutionView, SolutionEdit],
  schedule: [ScheduleView, ScheduleEdit],
  followons: [FollowView, FollowEdit],
  deps: [DepsView, DepsEdit],
};

function TabContent({ k, tab, edit, done }: { k: Concept; tab: TabK; edit: boolean; done: () => void }) {
  if (tab === 'onepager') return <OnePagerPanel k={k} fallback={<OnePager k={k} />} />;
  const [View, Edit] = PARTS[tab];
  return edit ? <Edit k={k} done={done} /> : <View k={k} />;
}
