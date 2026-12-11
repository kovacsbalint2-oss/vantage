import { type Card } from '@vantage/shared';
import { api } from '../../api';
import { openModal, toast, write } from '../../ui';
import { ReasonForm } from '../Roadmap';
import { openCard } from './open';

/** a copy of the item in the backlog, opened right away */
async function copyCard(c: Card) {
  const {
    id: _i,
    rev: _r,
    createdAt: _a,
    createdBy: _b,
    updatedAt: _c,
    updatedBy: _d,
    jira: _j,
    review: _rv,
    ...rest
  } = c;
  const r = await write(() =>
    api.create<Card>('cards', { ...rest, title: `${c.title} (copy)`, status: 'backlog' }, `Copy of “${c.title}”`),
  );
  if (r) {
    toast('Copy created.');
    openCard(r.id, true);
  }
}

/** moves the item to the trash after a reason; dependents lose it as a prerequisite */
async function deleteCard(c: Card, dependents: Card[]) {
  const reason = await openModal<string>(close => (
    <ReasonForm
      title={`Delete “${c.title}”?`}
      hint={`It goes to the trash and can be restored. ${dependents.length ? `${dependents.length} item(s) depend on it; the dependency is removed from them.` : ''}`}
      onDone={close}
    />
  ));
  if (!reason) return;
  const ok = await write(async () => {
    /* one transaction: the dependents lose the link and the item goes to the trash together */
    await api.batch([
      ...dependents.map(d => ({
        col: 'cards' as const,
        id: d.id,
        set: { prereqs: d.prereqs.filter(p => p !== c.id) },
        reason: `Prerequisite “${c.title}” deleted`,
      })),
      { op: 'delete' as const, col: 'cards' as const, id: c.id, reason },
    ]);
    return true;
  });
  if (ok) {
    openCard(null);
    toast('Moved to the trash.');
  }
}

/** turns a capability into a marketable moment */
async function convertToMoment(c: Card) {
  const ok = await write(f =>
    api.patch<Card>(
      'cards',
      c.id,
      { kind: 'moment', outcome: c.spec.goal || '', lanes: [] },
      'Converted into a marketable moment',
      f,
    ),
  );
  if (ok) toast('Now a marketable moment.');
}

/** copy, convert and delete */
export function CardActions({ c, moment, dependents }: { c: Card; moment: boolean; dependents: Card[] }) {
  return (
    <div className="dacts">
      {!moment && (
        <button type="button" className="btn sm" onClick={() => copyCard(c)}>
          Copy
        </button>
      )}
      {!moment && (
        <button type="button" className="btn sm" onClick={() => convertToMoment(c)}>
          Convert to marketable moment
        </button>
      )}
      <button type="button" className="btn sm danger" onClick={() => deleteCard(c, dependents)}>
        Delete
      </button>
    </div>
  );
}
