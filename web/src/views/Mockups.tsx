import { nowIso } from '../lib/data';
import {
  cleanScreens,
  mockupRules,
  type Concept,
  type DesignSystem,
  type MockScreen,
  type Mockup,
} from '@vantage/shared';
import { api } from '../api';
import { aiFeedback, aiReady, runAi } from '../aiui';
import { openModal, toast, write } from '../ui';
import { rid } from '../components/kit';
import { dsPanel, getDs } from './DesignSystem';

/** Mockups for concept service elements: drawn from a block list (AI or rule-based), reviewed, versioned by note. */
/** CSS variables for a mockup: neutral, or the design system's tokens in colour mode */
function mockStyle(ds: DesignSystem | undefined): React.CSSProperties {
  const c = ds?.colors || {};
  return {
    '--mk-pri': c.primary || '#111',
    '--mk-bg': c.background || '#fff',
    '--mk-fg': c.text || '#111',
    '--mk-mut': c.muted || '#666',
    '--mk-line': c.line || '#bbb',
    '--mk-surf': c.surface || '#f3f3f3',
    '--mk-rad': `${ds?.radius || 4}px`,
    fontFamily: ds?.font || undefined,
  } as React.CSSProperties;
}
export function MockView({ m }: { m: Pick<Mockup, 'screens' | 'platform' | 'color'> }) {
  const ds = getDs();
  const style = mockStyle(m.color ? ds : undefined);
  const nav = m.platform === 'mobile' ? ds?.nav || [] : ds?.menu || [];
  return (
    <div className={`mk mk-${m.platform}`} style={style}>
      {m.screens.map((s, i) => (
        <figure key={i} className="mkscr" aria-label={`Screen ${i + 1}: ${s.title}`}>
          <span className="mkstamp">MOCKUP</span>
          {m.platform === 'web' && (
            <div className="mkmenu">
              {(nav.length ? nav : ['Home', 'Help']).map(n => (
                <span key={n}>{n}</span>
              ))}
            </div>
          )}
          <div className="mkbody">
            {s.blocks.map((b, j) => (
              <Blk key={j} b={b} />
            ))}
          </div>
          {m.platform === 'mobile' && nav.length > 0 && (
            <div className="mknav">
              {nav.slice(0, 5).map(n => (
                <span key={n}>{n}</span>
              ))}
            </div>
          )}
          <figcaption>
            {i + 1}. {s.title}
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
function Blk({ b }: { b: MockScreen['blocks'][number] }) {
  switch (b.t) {
    case 'title':
      return <h5>{b.text}</h5>;
    case 'button':
      return <span className="mkbtn">{b.text || 'Continue'}</span>;
    case 'input':
      return <span className="mkin">{b.text || 'Field'}</span>;
    case 'list':
      return (
        <ul className="mklist">
          {(b.items || []).map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      );
    case 'card':
      return (
        <div className="mkcard">
          <b>{b.text}</b>
          {(b.items || []).map((x, i) => (
            <div key={i}>{x}</div>
          ))}
        </div>
      );
    case 'tabs':
      return (
        <div className="mktabs">
          {(b.items || []).map((x, i) => (
            <span key={i} className={i ? '' : 'on'}>
              {x}
            </span>
          ))}
        </div>
      );
    case 'notice':
      return <p className="mknote">{b.text}</p>;
    case 'image':
      return <div className="mkimg" aria-hidden="true" />;
    default:
      return <p>{b.text}</p>;
  }
}
type MkReq = { platform: 'mobile' | 'web'; color: boolean; note: string };
async function askMk(title: string, prev?: Mockup): Promise<MkReq | undefined> {
  const ds = getDs();
  return openModal<MkReq>(close => (
    <form
      onSubmit={e => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        close({
          platform: f.get('p') === 'web' ? 'web' : 'mobile',
          color: f.get('c') === 'on',
          note: String(f.get('n') || '').trim(),
        });
      }}
    >
      <h3>{prev ? 'New version of the mockup' : `Mockup for “${title}”`}</h3>
      <div className="grid2">
        <label className="field">
          Platform
          <select name="p" defaultValue={prev?.platform || 'mobile'}>
            <option value="mobile">Mobile app</option>
            <option value="web">Web</option>
          </select>
        </label>
        <label className="chk">
          <input type="checkbox" name="c" defaultChecked={prev?.color ?? false} /> Colour mode (design system tokens)
        </label>
      </div>
      <label className="field">
        {prev ? 'What should change?' : 'Note'} <span className="hint">{prev ? 'required' : 'optional'}</span>
        <textarea name="n" rows={3} required={!!prev} />
      </label>
      <p className="hint">
        Design system: <b>{ds?.name || 'generic patterns'}</b>{' '}
        <button type="button" className="linkish" onClick={() => dsPanel()}>
          {ds?.name ? 'Change' : 'Attach yours'}
        </button>
        {!aiReady() && ' · Without the AI connection a neutral three-screen flow is drawn.'}
      </p>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button className={`btn ${aiReady() ? 'ai' : 'pri'}`}>{aiReady() ? '✦ Generate' : 'Draw'}</button>
      </div>
    </form>
  ));
}
export async function makeMockup(k: Concept, elId: string, prev?: Mockup) {
  const e = k.elements.find(x => x.id === elId);
  if (!e) return;
  const r = await askMk(e.name, prev);
  if (!r) return;
  let screens: MockScreen[] = [];
  let engine: 'rules' | 'ai' = 'rules';
  if (aiReady()) {
    const out = await runAi<{ screens: MockScreen[] }>('mockup', {
      conceptId: k.id,
      elementId: elId,
      platform: r.platform,
      instruction: [prev ? `Previous version: ${JSON.stringify(prev.screens).slice(0, 3000)}` : '', r.note]
        .filter(Boolean)
        .join('\n'),
    });
    if (!out) return;
    screens = cleanScreens(out.screens);
    engine = 'ai';
  } else screens = mockupRules(e.name, e.desc);
  if (!screens.length) {
    toast('The AI gave no usable screens.');
    return;
  }
  const m: Mockup = {
    id: rid('mk'),
    target: { type: 'element', id: elId },
    platform: r.platform,
    screens,
    note: r.note,
    engine,
    ai: engine === 'ai',
    at: nowIso(),
    by: api.name,
    color: r.color,
  };
  const keep = await openModal<boolean>(
    close => (
      <div>
        <h3>
          {e.name} — {engine === 'ai' ? '✦ AI mockup' : 'rule-based mockup'}
        </h3>
        <MockView m={m} />
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => close(false)}>
            Discard
          </button>
          <button type="button" className="btn pri" onClick={() => close(true)}>
            Keep on the concept
          </button>
        </div>
      </div>
    ),
    true,
  );
  if (!keep) {
    if (engine === 'ai') aiFeedback('mockup', e.name);
    return;
  }
  const cur = api.data.concepts.get(k.id)!;
  if (
    await write(f =>
      api.patch<Concept>(
        'concepts',
        k.id,
        { mockups: [...(cur.mockups || []), m] },
        `Mockup added for “${e.name}”${r.note ? `: ${r.note}` : ''}`,
        f,
      ),
    )
  )
    toast(engine === 'ai' ? 'Kept. It stays marked AI-generated until reviewed.' : 'Kept.');
}
async function openMock(k: Concept, m: Mockup) {
  const e = k.elements.find(x => x.id === m.target.id);
  const ro = !api.canWrite;
  const act = await openModal<'ok' | 'new' | 'del'>(
    close => (
      <div>
        <h3>
          {e?.name || 'Mockup'} {m.ai && <span className="prov">AI-generated</span>}
        </h3>
        <p className="hint">
          {new Date(m.at).toLocaleDateString('en-GB')} · {m.by} · {m.platform}
          {m.note ? ` · “${m.note}”` : ''}
        </p>
        <MockView m={m} />
        <div className="acts">
          {!ro && (
            <button type="button" className="btn ghost" onClick={() => close('del')}>
              Delete
            </button>
          )}
          <span className="sp" />
          {!ro && m.ai && (
            <button type="button" className="btn" onClick={() => close('ok')}>
              ✓ Reviewed, OK
            </button>
          )}
          {!ro && e && (
            <button type="button" className="btn" onClick={() => close('new')}>
              New version from a note
            </button>
          )}
          <button type="button" className="btn pri" onClick={() => close()}>
            Close
          </button>
        </div>
      </div>
    ),
    true,
  );
  const cur = api.data.concepts.get(k.id)!;
  const ms = cur.mockups || [];
  if (act === 'ok')
    await write(f =>
      api.patch<Concept>(
        'concepts',
        k.id,
        { mockups: ms.map(x => (x.id === m.id ? { ...x, ai: false } : x)) },
        'Mockup reviewed',
        f,
      ),
    );
  if (act === 'del')
    await write(f =>
      api.patch<Concept>('concepts', k.id, { mockups: ms.filter(x => x.id !== m.id) }, 'Mockup removed', f),
    );
  if (act === 'new' && e) await makeMockup(cur, e.id, m);
}
export function ElementMocks({ k, elId }: { k: Concept; elId: string }) {
  const ms = (k.mockups || []).filter(m => m.target.id === elId);
  return (
    <div className="elmk">
      {ms.map((m, i) => (
        <button
          key={m.id}
          type="button"
          className="mkthumb"
          onClick={() => openMock(k, m)}
          aria-label={`Open mockup ${i + 1}`}
        >
          <MockView m={{ ...m, screens: m.screens.slice(0, 1) }} />
          {m.ai && <span className="prov">AI</span>}
        </button>
      ))}
      {api.canWrite && (
        <button type="button" className="btn sm ghost" onClick={() => makeMockup(k, elId)}>
          {aiReady() ? '✦ ' : ''}Mockup
        </button>
      )}
    </div>
  );
}
