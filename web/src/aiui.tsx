import { useState } from 'react';
import type { AiTask } from '@vantage/shared';
import { api } from './api';
import { openModal, toast } from './ui';
/** AI calls go to the server (admin only); the result is always a proposal the person reviews */
export const aiReady = () => api.me.role === 'admin' && !!api.me.ai;
export async function runAi<T>(task: AiTask, params: Record<string, string>): Promise<T | undefined> {
  toast('✦ Working…');
  try {
    return await api.req<T>('POST', `/api/ai/${task}`, params);
  } catch (e) {
    toast((e as Error).message);
    return undefined;
  }
}
const REASONS = [
  'Off strategy',
  'Wrong facts',
  'Too generic',
  'Too long',
  'Not our terminology',
  'Missed the point',
  'Wrong format',
];
/** when an AI answer is discarded, ask why; the answer goes to the task's skill and is used from the next call */
export async function aiFeedback(task: AiTask, excerpt: string) {
  const r = await openModal<{ reasons: string[]; note: string }>(close => <FbForm onDone={close} />);
  if (!r) return;
  try {
    await api.req('POST', `/api/skills/${task}/feedback`, { ...r, excerpt: excerpt.slice(0, 400) });
    toast('Thanks — the AI takes it into account from the next answer.');
  } catch (e) {
    toast((e as Error).message);
  }
}
function FbForm({ onDone }: { onDone: (v?: { reasons: string[]; note: string }) => void }) {
  const [sel, setSel] = useState<string[]>([]);
  const [note, setNote] = useState('');
  return (
    <div>
      <h3>What was wrong with the AI’s answer?</h3>
      <p className="hint">It goes to the skill of this AI feature, and the next answers take it into account.</p>
      <div className="fbchips">
        {REASONS.map(x => (
          <label key={x} className="fbchip">
            <input
              type="checkbox"
              checked={sel.includes(x)}
              onChange={e => setSel(e.target.checked ? [...sel, x] : sel.filter(y => y !== x))}
            />
            <span>{x}</span>
          </label>
        ))}
      </div>
      <label className="field">
        What should it do instead? <span className="hint">optional</span>
        <textarea rows={3} value={note} onChange={e => setNote(e.target.value)} />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Skip
        </button>
        <button
          type="button"
          className="btn pri"
          disabled={!sel.length && !note.trim()}
          onClick={() => onDone({ reasons: sel, note: note.trim() })}
        >
          Teach the AI
        </button>
      </div>
    </div>
  );
}
export const show = (v: unknown) => (v == null || v === '' ? '—' : Array.isArray(v) ? v.join('\n') : String(v));

/** asks the person what the AI should change; resolves to the text, or undefined when cancelled */
export function askInstruction(title: string, placeholder: string, action: string) {
  return openModal<string>(close => (
    <form
      onSubmit={e => {
        e.preventDefault();
        close(String(new FormData(e.currentTarget).get('i') || ''));
      }}
    >
      <h3>{title}</h3>
      <label className="field">
        What should change?
        <textarea name="i" rows={3} required autoFocus placeholder={placeholder} />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button className="btn ai">{action}</button>
      </div>
    </form>
  ));
}
