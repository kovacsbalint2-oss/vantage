import { api } from '../api';
import { useApi } from '../useApi';
import { toast } from '../ui';

/** title conflicts between Vantage and Jira; a person keeps one side */
export function JiraConflicts({ only }: { only?: string }) {
  const a = useApi();
  const list = [...a.data.cards.values()].filter(c => c.jira?.conflict && (!only || c.id === only));
  if (!list.length) return null;
  const admin = a.me.role === 'admin';
  const keep = async (id: string, k: 'vantage' | 'jira') => {
    try {
      await api.req('POST', '/api/jira/resolve', { cardId: id, keep: k });
      await api.poll();
      toast('Resolved.');
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return (
    <div className="jconf">
      {!only && <h3>Title conflicts ({list.length})</h3>}
      {list.map(c => (
        <div key={c.id} className="warnline">
          <p>
            <b>Jira {c.jira!.key}</b>: the title changed on both sides since the last sync.
          </p>
          <p>
            Vantage: “{c.jira!.conflict!.vantage}”<br />
            Jira: “{c.jira!.conflict!.jira}”
          </p>
          {admin ? (
            <div className="vrow">
              <button type="button" className="btn sm" onClick={() => keep(c.id, 'vantage')}>
                Keep the Vantage title
              </button>
              <button type="button" className="btn sm" onClick={() => keep(c.id, 'jira')}>
                Take the Jira title
              </button>
            </div>
          ) : (
            <p className="hint">An admin decides which title stays.</p>
          )}
        </div>
      ))}
    </div>
  );
}
