import { allCards, nowIso, upsert } from '../lib/data';
import { type ReactNode } from 'react';
import { OP_BOXES, onePagerRules, type Concept, type OnePager, type OnePagerTemplate } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { aiFeedback, aiReady, runAi } from '../aiui';
import { openModal, toast, write } from '../ui';

/** One-pager stored on the concept: drafted by rules or AI, workspace box titles, review and print. */
const opBoxes = () => {
  const t = api.data.settings.get('onepager') as unknown as OnePagerTemplate | undefined;
  return t?.boxes?.length === 6 ? t.boxes : OP_BOXES;
};
/** state and actions of OnePagerPanel */
function useOnePagerPanelState({ k, fallback }: { k: Concept; fallback: ReactNode }) {
  useApi();
  const ro = !api.canWrite;
  const op = k.onepager;
  const gen = async (ai: boolean) => {
    let p: OnePager;
    if (ai) {
      const r = await runAi<{
        title: string;
        meta: string;
        stats: OnePager['stats'];
        boxes: { h: string; items: string[] }[];
      }>('one_pager', { conceptId: k.id });
      if (!r?.boxes?.length) return;
      p = {
        title: r.title || k.title,
        meta: r.meta || '',
        stats: (r.stats || []).slice(0, 4).map(s => ({
          k: String(s.k || ''),
          v: String(s.v || '[to clarify]'),
          src: s.src ? String(s.src) : undefined,
        })),
        boxes: opBoxes().map((h, i) => ({ h, items: (r.boxes[i]?.items || ['[to clarify]']).map(String).slice(0, 4) })),
        engine: 'ai',
        ai: true,
        at: nowIso(),
      };
    } else p = onePagerRules(k, allCards(), opBoxes());
    if (
      await write(f =>
        api.patch<Concept>(
          'concepts',
          k.id,
          { onepager: p },
          `One-pager drafted (${ai ? 'AI' : 'rules'})${ai ? ' — awaiting review' : ''}`,
          f,
        ),
      )
    )
      toast(ai ? 'Drafted. It stays marked AI-generated until you accept it.' : 'Drafted from the concept.');
  };
  const accept = () =>
    op &&
    write(f =>
      api.patch<Concept>('concepts', k.id, { onepager: { ...op, ai: false } }, 'One-pager reviewed and accepted', f),
    );
  const discard = async () => {
    if (!op) return;
    const wasAi = op.ai;
    if (
      (await write(f =>
        api.patch<Concept>('concepts', k.id, { onepager: null as unknown as OnePager }, 'One-pager discarded', f),
      )) &&
      wasAi
    )
      aiFeedback('one_pager', k.title);
  };
  return { fallback, ro, op, gen, accept, discard };
}
type OnePagerPanelState = ReturnType<typeof useOnePagerPanelState>;

export function OnePagerPanel({ k, fallback }: { k: Concept; fallback: ReactNode }) {
  const s = useOnePagerPanelState({ k, fallback });
  return (
    <>
      <OnePagerBar s={s} />
      <OnePagerBody s={s} />
    </>
  );
}
async function opTemplate() {
  const cur = api.data.settings.get('onepager');
  const b = await openModal<string[]>(close => (
    <form
      onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        close([0, 1, 2, 3, 4, 5].map(i => String(f.get(`b${i}`) || '').trim() || `Box ${i + 1}`));
      }}
    >
      <h3>One-pager boxes</h3>
      <p className="hint">The six box titles every drafted one-pager uses, for the whole workspace.</p>
      {opBoxes().map((x, i) => (
        <label key={i} className="field">
          Box {i + 1}
          <input name={`b${i}`} defaultValue={x} />
        </label>
      ))}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button className="btn pri">Save</button>
      </div>
    </form>
  ));
  if (!b) return;
  await upsert<OnePagerTemplate>(
    'settings',
    'onepager',
    { boxes: b },
    cur ? 'One-pager box titles changed' : 'One-pager box titles set',
  );
}

/** draft, AI, box titles, review and print */
function OnePagerBar({ s }: { s: OnePagerPanelState }) {
  const { ro, op, gen, accept, discard } = s;
  return (
    <div className="opbar">
      {!ro && (
        <>
          <button type="button" className="btn sm" onClick={() => gen(false)}>
            {op ? 'Redraft' : 'Draft'} from the concept
          </button>
          {aiReady() && (
            <button type="button" className="btn sm ai" onClick={() => gen(true)}>
              ✦ Generate with AI
            </button>
          )}
          <button type="button" className="btn sm ghost" onClick={opTemplate}>
            Box titles
          </button>
        </>
      )}
      <span className="sp" />
      {op?.ai && <span className="prov">AI-generated</span>}
      {op?.ai && !ro && (
        <button type="button" className="btn sm" onClick={accept}>
          ✓ Reviewed, OK
        </button>
      )}
      {op && !ro && (
        <button type="button" className="btn sm ghost" onClick={discard}>
          Discard
        </button>
      )}
      <button
        type="button"
        className="btn sm"
        onClick={() => {
          document.body.classList.add('print-op');
          window.print();
          setTimeout(() => document.body.classList.remove('print-op'), 500);
        }}
      >
        Print / PDF
      </button>
    </div>
  );
}

/** the stored one-pager, or the live view */
function OnePagerBody({ s }: { s: OnePagerPanelState }) {
  const { fallback, op } = s;
  return (
    <>
      {op ? (
        <article className="onepager">
          <header>
            <span className="kick">{op.meta}</span>
            <h2>{op.title}</h2>
          </header>
          <div className="opstats">
            {op.stats.map((s, i) => (
              <div key={i}>
                <b>{s.v}</b>
                <span>
                  {s.k}
                  {s.src ? ` · ${s.src}` : ''}
                </span>
              </div>
            ))}
          </div>
          <div className="opboxes">
            {op.boxes.map((b, i) => (
              <section key={i}>
                <h3>
                  <span>{i + 1}</span>
                  {b.h}
                </h3>
                <ul>
                  {b.items.map((x, j) => (
                    <li key={j}>{x}</li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </article>
      ) : (
        <>
          <p className="hint">Live view built from the concept’s own data. Draft a one-pager to freeze and edit it.</p>
          {fallback}
        </>
      )}
    </>
  );
}
