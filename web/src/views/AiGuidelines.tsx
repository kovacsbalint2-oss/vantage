import { splitLines } from '../lib/data';
import { useEffect, useState } from 'react';
import { type Skill } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { openModal, toast, write } from '../ui';

/** AI guidelines: the skill each AI feature follows, team feedback on its answers, and improving the skill from that feedback. */

export function SkillsView() {
  const a = useApi();
  const admin = a.me.role === 'admin';
  const ks = [...a.data.skills.values()].sort((x, y) => x.title.localeCompare(y.title));
  return (
    <section className="view">
      <h1>AI guidelines</h1>
      <p className="hint">
        Each AI feature follows its guideline. When someone rejects an AI answer, Vantage asks why; the feedback is sent
        with the next calls and can be folded into the guideline.
      </p>
      {!a.me.ai && (
        <p className="warnline">
          AI is not configured on the server (AI_PROVIDER). The guidelines can still be edited.
        </p>
      )}
      {ks.map(k => (
        <SkillCard key={k.id} k={k} admin={admin} />
      ))}
    </section>
  );
}
/** state and actions of SkillCard */
function useSkillCardState({ k, admin }: { k: Skill; admin: boolean }) {
  const [t, setT] = useState(k.text);
  const [ex, setEx] = useState(k.examples.join('\n'));
  useEffect(() => {
    setT(k.text);
    setEx(k.examples.join('\n'));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset the form only when the stored guideline changes
  }, [k.rev]);
  const open = k.feedback.filter(f => !f.applied);
  const changed = t !== k.text || ex !== k.examples.join('\n');
  const improve = async () => {
    toast('✦ Improving the guideline…');
    let r: { text: string; changes?: string[] };
    try {
      r = await api.req('POST', `/api/ai-improve/${k.id}`, {});
    } catch (e) {
      toast((e as Error).message);
      return;
    }
    const nt = await openModal<string>(close => <ImproveForm k={k} r={r} onDone={close} />, true);
    if (!nt) return;
    if (
      await write(f =>
        api.patch<Skill>(
          'skills',
          k.id,
          { text: nt, feedback: k.feedback.map(x => (x.applied ? x : { ...x, applied: true })) },
          `Guideline improved from ${open.length} feedback item(s)`,
          f,
        ),
      )
    )
      toast('Guideline updated. The previous version is in the log.');
  };
  return { k, admin, t, setT, ex, setEx, open, changed, improve };
}
type SkillCardState = ReturnType<typeof useSkillCardState>;

function SkillCard({ k, admin }: { k: Skill; admin: boolean }) {
  const s = useSkillCardState({ k, admin });
  const { t, setT, ex, setEx, changed } = s;
  return (
    <article className="skill">
      <h2>{k.title}</h2>
      <p className="hint">{k.where}</p>
      <label className="field">
        Guideline
        <textarea rows={5} value={t} readOnly={!admin} onChange={e => setT(e.target.value)} />
      </label>
      <label className="field">
        Good examples <span className="hint">one per line</span>
        <textarea rows={3} value={ex} readOnly={!admin} onChange={e => setEx(e.target.value)} />
      </label>
      {admin && (
        <div className="vrow">
          <span className="sp" />
          <button
            type="button"
            className="btn sm pri"
            disabled={!changed}
            onClick={async () => {
              if (
                await write(f =>
                  api.patch<Skill>('skills', k.id, { text: t, examples: splitLines(ex) }, 'Guideline edited', f),
                )
              )
                toast('Saved.');
            }}
          >
            Save
          </button>
        </div>
      )}
      <FeedbackBox s={s} />
    </article>
  );
}
const a_ai = () => !!api.me.ai;
function ImproveForm({
  k,
  r,
  onDone,
}: {
  k: Skill;
  r: { text: string; changes?: string[] };
  onDone: (v?: string) => void;
}) {
  const [t, setT] = useState(r.text || '');
  return (
    <div>
      <h3>✦ Improve “{k.title}”</h3>
      <div className="cmp">
        <div>
          <span className="kick">Current</span>
          <p className="pre">{k.text || '(empty)'}</p>
        </div>
        <div>
          <span className="kick">Proposed</span>
          <textarea rows={8} value={t} onChange={e => setT(e.target.value)} />
        </div>
      </div>
      {(r.changes || []).length > 0 && (
        <ul>
          {r.changes!.map(c => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => onDone()}>
          Keep current
        </button>
        <button type="button" className="btn pri" disabled={!t.trim()} onClick={() => onDone(t.trim())}>
          Apply to the guideline
        </button>
      </div>
    </div>
  );
}

/** open feedback and the improve button */
function FeedbackBox({ s }: { s: SkillCardState }) {
  const { k, admin, open, improve } = s;
  return (
    <div className="fbbox">
      <div className="fbhead">
        <span className="kick">Feedback</span>
        <b>{open.length}</b>
        <span className="hint">open · {k.feedback.length - open.length} folded in</span>
        {admin && open.length > 0 && a_ai() && (
          <button type="button" className="btn sm ai" onClick={improve}>
            ✦ Improve from feedback
          </button>
        )}
      </div>
      {k.feedback.length ? (
        <ul>
          {k.feedback
            .slice(-6)
            .reverse()
            .map((f, i) => (
              <li key={i} className={f.applied ? 'applied' : ''}>
                <b>{f.reasons.join(', ') || 'Note'}</b>
                {f.note ? ` — ${f.note}` : ''}{' '}
                <span className="hint">
                  {f.at.slice(0, 10)} · {f.by}
                  {f.applied ? ' · folded in' : ''}
                </span>
              </li>
            ))}
        </ul>
      ) : (
        <p className="hint">No feedback yet.</p>
      )}
    </div>
  );
}
