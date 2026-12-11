import { useEffect, useState } from 'react';
import { lateDeps, type Card, type LogEntry } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { write } from '../ui';
import { AiMarks, CardAi } from './CardAi';
import { AgentSpecBtn } from './CardExtras';
import { ExtForCard } from './ExternalDeps';
import { JiraConflicts } from './JiraConflicts';
import { CardActions } from './card/Actions';
import { DependencySection } from './card/Dependencies';
import { CapabilityFields, MomentFields, PlanningRow } from './card/Fields';
import { HistorySection, LegalSection, ReviewSection, SpecSection } from './card/Sections';
import { takeFocusTitle, openCard, useOpen } from './card/open';
import { Field, quarterOptions } from './card/shared';

export function CardDrawer() {
  const id = useOpen();
  const a = useApi();
  const c = id ? a.data.cards.get(id) : undefined;
  useEffect(() => {
    if (!id) return;
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.modal')) openCard(null);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [id]);
  useEffect(() => {
    if (c && takeFocusTitle()) {
      setTimeout(() => (document.getElementById('cd-title') as HTMLInputElement | null)?.select(), 50);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- focus once per opened item
  }, [c?.id]);
  if (!id) return null;
  if (!c)
    return (
      <aside className="drawer" aria-label="Item">
        <button type="button" className="x" onClick={() => openCard(null)} aria-label="Close">
          ✕
        </button>
        <p className="hint">This item was deleted.</p>
      </aside>
    );
  return <CardPanel key={c.id} c={c} />;
}

/** the drawer content for one item; remounted per item, so its local state starts fresh */
function CardPanel({ c }: { c: Card }) {
  const a = useApi();
  const [log, setLog] = useState<LogEntry[] | null>(null);
  const ro = !a.canWrite,
    cards = a.data.cards,
    strat = a.data.strategy.get('main');
  const save = (set: Partial<Card>, reason?: string) => write(f => api.patch<Card>('cards', c.id, set, reason, f));
  const spec = (k: keyof Card['spec']) => (val: string | string[]) => save({ spec: { ...c.spec, [k]: val } });
  const legal = (k: keyof Card['legal']) => (val: string | string[]) =>
    save({ legal: { ...c.legal, [k]: val as string } });
  const quarters = quarterOptions(cards);
  const dependents = [...cards.values()].filter(x => x.prereqs.includes(c.id));
  const late = lateDeps(cards, c);
  const moment = c.kind === 'moment';
  const lanes = [...a.data.lanes.values()].sort((x, y) => x.order - y.order);
  const showLog = async () => setLog(await api.log({ recId: c.id }));

  return (
    <aside className="drawer" aria-labelledby="cd-title-h">
      <div className="dhead">
        <span className="kick">
          {moment ? 'Marketable moment' : c.kind === 'improvement' ? 'Service improvement' : 'Capability'}
        </span>
        <button type="button" className="x" onClick={() => openCard(null)} aria-label="Close">
          ✕
        </button>
      </div>
      <h2 id="cd-title-h" className="vh">
        {c.title}
      </h2>
      <DrawerJump id={c.id} />
      <Field id="cd-title" label="Title" value={c.title} ro={ro} onSave={val => save({ title: val as string })} />
      <div className="vrow">
        <CardAi c={c} />
        <span className="sp" />
        {c.jira?.key && (
          <span
            className="jkey"
            title={c.jira.syncedAt ? `Last export ${c.jira.syncedAt.slice(0, 16).replace('T', ' ')}` : undefined}
          >
            Jira {c.jira.key}
          </span>
        )}
        <AgentSpecBtn c={c} />
      </div>
      <AiMarks c={c} />
      <JiraConflicts only={c.id} />
      <PlanningRow c={c} ro={ro} save={save} quarters={quarters} moment={moment} />
      {c.status === 'blocked' && c.blockedReason && <p className="warnline">Blocked: {c.blockedReason}</p>}
      {moment ? (
        <>
          <MomentFields c={c} ro={ro} save={save} cards={cards} a={a} />
        </>
      ) : (
        <>
          <CapabilityFields c={c} ro={ro} strat={strat} save={save} lanes={lanes} a={a} />

          <SpecSection c={c} ro={ro} spec={spec} />
          <LegalSection c={c} ro={ro} save={save} legal={legal} />
          <DependencySection c={c} ro={ro} cards={cards} save={save} dependents={dependents} late={late} />
          <ExtForCard c={c} />
        </>
      )}
      <ReviewSection c={c} ro={ro} save={save} />
      {!ro && <CardActions c={c} moment={moment} dependents={dependents} />}
      <HistorySection log={log} showLog={showLog} />
      <p className="hint">
        Last change: {new Date(c.updatedAt).toLocaleString('en-GB')} · {c.updatedBy}
      </p>
    </aside>
  );
}

/** quick jumps to the drawer's sections, so a long item does not need scrolling */
function DrawerJump({ id }: { id: string }) {
  const [heads, setHeads] = useState<string[]>([]);
  useEffect(() => {
    setHeads([...document.querySelectorAll('.drawer .dsec > h3')].map(h => h.textContent || ''));
  }, [id]);
  if (heads.length < 2) return null;
  const go = (i: number) =>
    document.querySelectorAll('.drawer .dsec > h3')[i]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <nav className="djump" aria-label="Sections of this item">
      {heads.map((h, i) => (
        <button key={h} type="button" onClick={() => go(i)}>
          {h}
        </button>
      ))}
    </nav>
  );
}
export { openCard } from './card/open';
