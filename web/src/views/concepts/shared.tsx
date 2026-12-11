import { useEffect, useState, type ReactNode } from 'react';
import { deliverablePeriod, type Concept } from '@vantage/shared';
import { api } from '../../api';
import { toast, write } from '../../ui';
import { useBuffer } from '../../components/kit';

export const conceptLink = (id: string) => `#/concepts/${id}`;

export const useSub = () => {
  const get = () => location.hash.replace(/^#\/?/, '').split('/')[1] || '';
  const [s, set] = useState(get);
  useEffect(() => {
    const h = () => set(get());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  return s;
};

export const half = (q: string) => `20${q.slice(0, 2)} H${+q[3] <= 2 ? 1 : 2}`;

export const blankConcept = (priority: number): Partial<Concept> => ({
  title: 'New concept',
  status: 'Drafted',
  priority,
  summary: { pill: '', problem: '', goal: '', why: '', value: '' },
  kpis: [],
  vision: '',
  elements: [],
  flow: [],
  notDoing: [],
  deliverables: [],
  followOns: [],
  external: [],
  legal: { state: '', notes: '' },
  questions: [],
});

export const cardsOf = (k: string) =>
  [...api.data.cards.values()].filter(c => c.concepts.includes(k) && c.kind !== 'moment');

export function toClarify(k: Concept): string[] {
  const out: string[] = [];
  if (!k.summary.pill) out.push('one-sentence summary');
  if (!k.summary.problem) out.push('problem');
  if (!k.kpis.length) out.push('success measures');
  k.kpis.forEach(x => {
    if (!x.target || /clarify/i.test(x.target)) out.push(`target of “${x.name}”`);
  });
  if (!k.deliverables.length) out.push('deliverables');
  k.deliverables.forEach(d => {
    if (!d.exit) out.push(`exit criterion of “${d.name}”`);
    if (!deliverablePeriod(api.data.cards.values(), d.id, d.plannedQ).from) out.push(`period of “${d.name}”`);
  });
  if (!k.legal.state) out.push('legal readiness');
  return out;
}

/* ---------- save helper for the edit forms ---------- */
export function EditForm<T extends Partial<Concept>>({
  k,
  init,
  done,
  children,
  what,
}: {
  k: Concept;
  init: T;
  done: () => void;
  what: string;
  children: (v: T, set: (p: Partial<T>) => void) => ReactNode;
}) {
  const [v, setV, changed, reset] = useBuffer<T>(init, `concept-${k.id}-${what}`);
  const save = async () => {
    const r = await write(f => api.patch<Concept>('concepts', k.id, v as Partial<Concept>, `${what} edited`, f));
    if (r) {
      toast('Saved.');
      done();
    }
  };
  return (
    <form
      className="cedit"
      onSubmit={e => {
        e.preventDefault();
        save();
      }}
    >
      {children(v, p => setV({ ...v, ...p }))}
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
        <button className="btn pri" disabled={!changed}>
          Save
        </button>
      </div>
    </form>
  );
}

export const P = ({ t, children }: { t: string; children: ReactNode }) => (
  <section className="cpart">
    <h3>{t}</h3>
    {children}
  </section>
);

export const Txt = ({ v }: { v: string }) =>
  v ? <p className="pre">{v}</p> : <p className="missing">Not written yet.</p>;

export const DTYPE: Record<string, string> = {
  preparation: 'preparation',
  'first-release': 'first release',
  extension: 'extension',
  live: 'already live',
  conditional: 'conditional',
};

export const LEGAL: Record<string, string> = {
  '': 'not rated',
  red: 'Red — blocking issue',
  yellow: 'Yellow — in progress',
  green: 'Green — fine for this stage',
};
