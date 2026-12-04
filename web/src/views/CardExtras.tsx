import { allCards, nowIso } from '../lib/data';
import { agentSpec, type Card } from '@vantage/shared';
import { api } from '../api';
import { useApi } from '../useApi';
import { openModal, toast, write } from '../ui';

/** Card drawer extras: off-strategy exception with a reason, agent spec export. */
export function OffStrategy({ c }: { c: Card }) {
  useApi();
  if (c.goal || c.kind === 'moment') return null;
  const ro = !api.canWrite;
  const rec = async () => {
    const r = await openModal<string>(close => (
      <form
        onSubmit={e => {
          e.preventDefault();
          close(String(new FormData(e.currentTarget).get('r') || '').trim());
        }}
      >
        <h3>Keep “{c.title}” off strategy</h3>
        <p className="hint">
          It serves no strategic goal. Record why it stays; the reason goes into the log and the item is no longer
          flagged.
        </p>
        <label className="field">
          Reason
          <textarea name="r" rows={3} required autoFocus />
        </label>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => close()}>
            Cancel
          </button>
          <button className="btn pri">Record exception</button>
        </div>
      </form>
    ));
    if (r)
      await write(f =>
        api.patch<Card>(
          'cards',
          c.id,
          { exception: { reason: r, by: api.name, at: nowIso() } },
          `Kept off strategy: ${r}`,
          f,
        ),
      );
  };
  return c.exception ? (
    <p className="hint">
      Off strategy by decision — {c.exception.reason}{' '}
      <span>
        ({c.exception.by}, {c.exception.at.slice(0, 10)})
      </span>{' '}
      {!ro && (
        <button
          type="button"
          className="linkish"
          onClick={() =>
            write(f =>
              api.patch<Card>(
                'cards',
                c.id,
                { exception: null as unknown as Card['exception'] },
                'Off-strategy exception removed',
                f,
              ),
            )
          }
        >
          Remove
        </button>
      )}
    </p>
  ) : (
    <p className="warnline">
      Off strategy: link a goal, or{' '}
      {ro ? (
        'ask an editor to record an exception.'
      ) : (
        <button type="button" className="linkish" onClick={rec}>
          record an exception with a reason
        </button>
      )}
    </p>
  );
}

/* ---------- agent spec ---------- */
export function AgentSpecBtn({ c }: { c: Card }) {
  if (c.kind === 'moment') return null;
  const open = async () => {
    const md = agentSpec(
      c,
      allCards(),
      api.data.strategy.get('main'),
      [...api.data.extdeps.values()],
      api.data.concepts.get(c.concepts[0])?.title,
    );
    await openModal(
      close => (
        <div>
          <h3>Agent spec</h3>
          <p className="hint">
            A self-contained brief for a coding agent (Claude Code, Copilot, Cursor) or a Jira issue: why, scope,
            acceptance checklist, dependencies and your guardrails.
          </p>
          <textarea className="mdout" readOnly rows={18} value={md} />
          <div className="acts">
            <button type="button" className="btn ghost" onClick={() => close()}>
              Close
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                const u = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
                const l = document.createElement('a');
                l.href = u;
                l.download = `${
                  c.title
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-|-$/g, '') || c.id
                }.md`;
                l.click();
                setTimeout(() => URL.revokeObjectURL(u), 1000);
              }}
            >
              Download .md
            </button>
            <button
              type="button"
              className="btn pri"
              onClick={() =>
                navigator.clipboard.writeText(md).then(
                  () => toast('Copied.'),
                  () => toast('The browser did not allow copying; select the text instead.'),
                )
              }
            >
              Copy
            </button>
          </div>
        </div>
      ),
      true,
    );
  };
  return (
    <button type="button" className="btn sm ghost" onClick={open}>
      Agent spec
    </button>
  );
}
