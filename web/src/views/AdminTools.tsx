import { useState } from 'react';
import { qAdd, qLabel, qNow, type Card } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { aiFeedback, aiReady, runAi } from '../aiui';
import { toast, write } from '../ui';
import { JiraConflicts } from './JiraConflicts';

/** Admin tools: executive export behind the integrity check, marketable moments, Jira export and sync. */
type Mom = { cardId: string; title: string; outcome: string; surface: string; sel: boolean };
/** state and actions of AdminTools */
function useAdminToolsState() {
  const a = useApi();
  const [moms, setMoms] = useState<Mom[] | null>(null);
  const [jq, setJq] = useState(qNow());
  const [chk, setChk] = useState<{ level: string; area: string; text: string }[] | null>(null);
  const refresh = async () => {
    const r = await runAi<{ moments: Omit<Mom, 'sel'>[] }>('moments', {});
    if (r) setMoms((r.moments || []).filter(m => a.data.cards.has(m.cardId)).map(m => ({ ...m, sel: true })));
  };
  const approve = async () => {
    const pick = (moms || []).filter(m => m.sel);
    if (!pick.length) return;
    const ok = await write(async () => {
      for (const m of pick) {
        const c = a.data.cards.get(m.cardId)!;
        await api.create<Card>(
          'cards',
          {
            kind: 'moment',
            title: m.title,
            q: c.q,
            lanes: c.lanes,
            status: 'backlog',
            outcome: m.outcome,
            pair: { type: 'card', id: c.id },
            concepts: c.concepts,
            deliverables: [],
            prereqs: [],
            spec: { goal: m.outcome, why: '', who: '', scope: [], ac: [], success: [], out: [], notes: '' },
            legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' },
            ai: ['title'],
            aiPrev: {},
          } as Partial<Card>,
          `Marketable moment approved for “${c.title}”`,
        );
      }
      return true;
    });
    if (ok) {
      toast(`${pick.length} moment(s) added to the roadmap.`);
      setMoms(null);
    }
  };
  const jira = async (path: string, body?: unknown) => {
    try {
      const r = await api.req<Record<string, number>>('POST', path, body);
      toast(
        Object.entries(r)
          .filter(([k]) => k !== 'ok')
          .map(([k, v]) => `${k}: ${v}`)
          .join(' · '),
      );
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const check = async () => {
    try {
      setChk(await api.req('GET', '/api/export/check'));
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const fail = chk?.some(c => c.level === 'FAIL');
  return { a, moms, setMoms, jq, setJq, chk, refresh, approve, jira, check, fail };
}
type AdminToolsState = ReturnType<typeof useAdminToolsState>;

export function AdminTools() {
  const s = useAdminToolsState();
  return (
    <>
      <ExecutiveExport s={s} />
      <MomentsRefresh s={s} />
      <JiraTools s={s} />
    </>
  );
}

/** integrity check and the executive HTML export */
function ExecutiveExport({ s }: { s: AdminToolsState }) {
  const { chk, check, fail } = s;
  return (
    <>
      <h2>Executive export</h2>
      <p className="hint">
        A single HTML file that works without scripts: summary, timeline, roadmap, decisions, reviewed concepts. It is
        blocked while the data integrity check fails.
      </p>
      <div className="vrow">
        <button type="button" className="btn sm" onClick={check}>
          Run the integrity check
        </button>
        {chk && !fail && (
          <a className="btn sm pri" href="/api/export/executive" download>
            Download executive HTML
          </a>
        )}
        <a className="btn sm ghost" href="/api/export/integrity.csv" download>
          Integrity CSV
        </a>
      </div>
      {chk && (
        <ul className="checks">
          {chk.length ? (
            chk.map((c, i) => (
              <li key={i} className={`lv-${c.level}`}>
                <b>{c.level}</b> {c.area}: {c.text}
              </li>
            ))
          ) : (
            <li className="lv-PASS">
              <b>PASS</b> No problems found.
            </li>
          )}
        </ul>
      )}
      {fail && (
        <p className="warnline">
          Fix the FAIL items first.{' '}
          <a href="/api/export/executive?force=1" download>
            Export anyway
          </a>{' '}
          (the file will contain the broken links).
        </p>
      )}
    </>
  );
}

/** AI proposals for marketable moments */
function MomentsRefresh({ s }: { s: AdminToolsState }) {
  const { a, moms, setMoms, refresh, approve } = s;
  return (
    <>
      <h2>Marketable moments</h2>
      <p className="hint">
        The AI proposes customer-visible moments for future capabilities that have none. Approved moments are paired
        with their capability and move with it.
      </p>
      {aiReady() ? (
        <button type="button" className="btn sm ai" onClick={refresh}>
          ✦ Refresh moments
        </button>
      ) : (
        <p className="hint">Needs the AI connection.</p>
      )}
      {moms &&
        (moms.length ? (
          <div className="moms">
            {moms.map((m, i) => {
              const up = (p: Partial<Mom>) => setMoms(moms.map((x, j) => (j === i ? { ...x, ...p } : x)));
              return (
                <div key={i} className="opt">
                  <label className="chk">
                    <input type="checkbox" checked={m.sel} onChange={e => up({ sel: e.target.checked })} /> for “
                    {a.data.cards.get(m.cardId)?.title}” ({qLabel(a.data.cards.get(m.cardId)!.q)})
                  </label>
                  <label className="field">
                    Title
                    <input value={m.title} onChange={e => up({ title: e.target.value })} />
                  </label>
                  <label className="field">
                    What customers notice
                    <input value={m.outcome} onChange={e => up({ outcome: e.target.value })} />
                  </label>
                </div>
              );
            })}
            <div className="vrow">
              <button
                type="button"
                className="btn sm ghost"
                onClick={() => {
                  setMoms(null);
                  aiFeedback('moments', 'Marketable moments');
                }}
              >
                Discard
              </button>
              <span className="sp" />
              <button type="button" className="btn sm pri" onClick={approve}>
                Approve selected
              </button>
            </div>
          </div>
        ) : (
          <p className="hint">Every future capability already has a moment.</p>
        ))}
    </>
  );
}

/** Jira export, sync and conflicts */
function JiraTools({ s }: { s: AdminToolsState }) {
  const { a, jq, setJq, jira } = s;
  return (
    <>
      <h2>Jira</h2>
      {a.me.jira ? (
        <>
          <p className="hint">
            Export creates or updates one issue per roadmap item of the quarter and links prerequisites as “Blocks”.
            Sync runs both ways: status comes from Jira; a title changed on one side wins, a title changed on both sides
            waits for you below. Set JIRA_SYNC_MINUTES on the server to sync automatically.
          </p>
          <div className="vrow">
            <select value={jq} onChange={e => setJq(e.target.value)} aria-label="Quarter">
              {[0, 1, 2, 3]
                .map(n => qAdd(qNow(), n))
                .map(q => (
                  <option key={q} value={q}>
                    {qLabel(q)}
                  </option>
                ))}
            </select>
            <button type="button" className="btn sm" onClick={() => jira('/api/jira/export', { q: jq })}>
              Export to Jira
            </button>
            <button type="button" className="btn sm ghost" onClick={() => jira('/api/jira/sync', {})}>
              Sync now
            </button>
          </div>
          <JiraConflicts />
        </>
      ) : (
        <p className="hint">
          Jira is not configured. Set JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN and JIRA_PROJECT on the server.
        </p>
      )}
    </>
  );
}
