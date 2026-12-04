import { upsert } from '../lib/data';
import { useState } from 'react';
import { type DesignSystem } from '@vantage/shared';
import { api } from '../api';
import { openModal, toast } from '../ui';

/** Design system for mockups: guidelines go to the AI, tokens drive the drawing in colour mode. */
export const getDs = () => api.data.settings.get('design') as unknown as DesignSystem | undefined;
const COLS: [keyof DesignSystem['colors'], string][] = [
  ['primary', 'Primary'],
  ['background', 'Background'],
  ['text', 'Text'],
  ['muted', 'Muted text'],
  ['line', 'Lines'],
  ['surface', 'Cards'],
];
export function parseDs(name: string, txt: string): Partial<DesignSystem> {
  if (/\.json$/i.test(name)) {
    const j = JSON.parse(txt);
    return {
      name: j.name || '',
      brand: j.brand || '',
      text: j.text || j.guidelines || '',
      colors: j.colors || {},
      font: j.font || '',
      radius: String(j.radius ?? ''),
      nav: j.nav || [],
      menu: j.menu || [],
    };
  }
  if (/\.css$/i.test(name)) {
    const v = (n: string) =>
      (new RegExp(`--(?:color-)?(?:${n})\\s*:\\s*([^;]+);`, 'i').exec(txt) || [])[1]?.trim() || '';
    const rad = (/--(?:radius|border-radius|radius-md)\s*:\s*([0-9.]+)px/i.exec(txt) || [])[1];
    return {
      text: `Visual tokens from ${name}.`,
      colors: {
        primary: v('primary|brand|accent'),
        background: v('background|bg'),
        text: v('text|fg|foreground|ink'),
        muted: v('muted|text-muted'),
        line: v('border|line'),
        surface: v('surface|card'),
      },
      font: ((/--(?:font|font-family|font-sans)\s*:\s*([^;]+);/i.exec(txt) || [])[1] || '').trim(),
      radius: rad ? String(Math.round(+rad)) : '',
    };
  }
  return { text: txt };
}
export async function dsPanel() {
  await openModal(close => <DsForm close={() => close()} />, true);
}
function DsForm({ close }: { close: () => void }) {
  const cur = getDs();
  const [v, setV] = useState<Partial<DesignSystem>>(() => ({
    name: '',
    brand: '',
    text: '',
    colors: {},
    font: '',
    radius: '',
    nav: [],
    menu: [],
    ...(cur || {}),
  }));
  const set = (p: Partial<DesignSystem>) => setV({ ...v, ...p });
  const read = async (f?: File) => {
    if (!f) return;
    try {
      const o = parseDs(f.name, await f.text());
      setV({
        ...v,
        ...Object.fromEntries(
          Object.entries(o).filter(([, x]) => x && (typeof x !== 'object' || Object.values(x).some(Boolean))),
        ),
        name: o.name || v.name || f.name.replace(/\.[^.]+$/, ''),
      });
      toast(`Read: ${f.name}`);
    } catch (e) {
      toast(`The file could not be read: ${(e as Error).message}`);
    }
  };
  const save = async (doc: Partial<DesignSystem>, msg: string) => {
    const ok = await upsert<DesignSystem>('settings', 'design', doc, msg);
    if (ok) {
      toast(msg);
      close();
    }
  };
  const list = (s: string) =>
    s
      .split(',')
      .map(x => x.trim())
      .filter(Boolean);
  return (
    <div>
      <h3>Design system for mockups</h3>
      <p className="hint">
        The guidelines go to the AI with every mockup; the colours, font and corner radius drive the drawing in colour
        mode. Black-and-white mode stays neutral.
      </p>
      <label className="dsdrop">
        Choose a file: .json tokens, .md or .txt guidelines, .css variables
        <input type="file" accept=".json,.md,.txt,.css" onChange={e => read(e.target.files?.[0])} />
      </label>
      <div className="grid2">
        <label className="field">
          Name
          <input value={v.name} onChange={e => set({ name: e.target.value })} placeholder="e.g. Acme DS 3" />
        </label>
        <label className="field">
          Brand
          <input value={v.brand} onChange={e => set({ brand: e.target.value })} />
        </label>
      </div>
      <label className="field">
        Guidelines for the AI
        <textarea
          rows={6}
          value={v.text}
          onChange={e => set({ text: e.target.value })}
          placeholder="Components, layout rules, tone of microcopy, do and don’t"
        />
      </label>
      <div className="dsgrid">
        {COLS.map(([k, l]) => (
          <label key={k} className="field">
            {l}
            <span className="dsc">
              <input
                type="color"
                value={/^#[0-9a-f]{6}$/i.test(v.colors?.[k] || '') ? v.colors![k] : '#000000'}
                onChange={e => set({ colors: { ...v.colors, [k]: e.target.value } })}
                aria-label={`${l} colour`}
              />
              <input
                value={v.colors?.[k] || ''}
                placeholder="not set"
                onChange={e => set({ colors: { ...v.colors, [k]: e.target.value } })}
                aria-label={`${l} hex`}
              />
            </span>
          </label>
        ))}
      </div>
      <div className="grid2">
        <label className="field">
          Font family
          <input value={v.font} onChange={e => set({ font: e.target.value })} placeholder="e.g. Inter, sans-serif" />
        </label>
        <label className="field">
          Corner radius (px)
          <input value={v.radius} onChange={e => set({ radius: e.target.value.replace(/[^0-9]/g, '') })} />
        </label>
        <label className="field">
          Mobile bottom navigation
          <input
            defaultValue={(v.nav || []).join(', ')}
            onBlur={e => set({ nav: list(e.target.value) })}
            placeholder="Home, Activity, Profile"
          />
        </label>
        <label className="field">
          Web menu
          <input
            defaultValue={(v.menu || []).join(', ')}
            onBlur={e => set({ menu: list(e.target.value) })}
            placeholder="Home, Requests, Help"
          />
        </label>
      </div>
      <div className="acts">
        {cur?.name && (
          <button
            type="button"
            className="btn ghost"
            onClick={() =>
              save(
                { name: '', brand: '', text: '', colors: {}, font: '', radius: '', nav: [], menu: [] },
                'Design system removed',
              )
            }
          >
            Remove
          </button>
        )}
        <span className="sp" />
        <button type="button" className="btn ghost" onClick={close}>
          Cancel
        </button>
        <button
          type="button"
          className="btn pri"
          disabled={!v.name?.trim() && !v.text?.trim()}
          onClick={() => save(v, `Design system “${v.name || 'attached'}” saved`)}
        >
          Save design system
        </button>
      </div>
    </div>
  );
}

export function adminDsLink() {
  return (
    <p>
      <button type="button" className="btn sm" onClick={() => dsPanel()}>
        Design system for mockups…
      </button>{' '}
      <span className="hint">
        {getDs()?.name ? `Attached: ${getDs()!.name}` : 'None attached; mockups use generic patterns.'}
      </span>
    </p>
  );
}
