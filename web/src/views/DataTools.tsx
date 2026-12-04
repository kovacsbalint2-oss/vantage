import { useState } from 'react';
import { api } from '../api';
import { openModal, toast } from '../ui';

/** Workspace data: full JSON export and checked import. */
type Report = { ok: boolean; errors: string[]; warnings: string[]; counts: Record<string, number> };
/** state and actions of DataTools */
function useDataToolsState() {
  const [st, setSt] = useState<{ name: string; body: unknown; rep: Report } | null>(null);
  const pick = async (f?: File) => {
    if (!f) return;
    let body: unknown;
    try {
      body = JSON.parse(await f.text());
    } catch {
      toast('The file is not valid JSON.');
      return;
    }
    try {
      setSt({ name: f.name, body, rep: await api.req<Report>('POST', '/api/admin/import/check', body) });
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const run = async () => {
    if (!st) return;
    const ok = await openModal<boolean>(close => (
      <div>
        <h3>Replace the whole workspace?</h3>
        <p>
          Everything in this workspace is replaced by “{st.name}”. A snapshot of the current state is taken first;
          restore it under Snapshots to undo the import.
        </p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => close(false)}>
            Cancel
          </button>
          <button type="button" className="btn pri" onClick={() => close(true)}>
            Replace the workspace
          </button>
        </div>
      </div>
    ));
    if (!ok) return;
    try {
      const r = await api.req<{ snapshot: string }>('POST', '/api/admin/import', st.body);
      await api.load();
      setSt(null);
      toast(`Imported. Undo: restore the snapshot taken just before (${r.snapshot.replace('_import.json', '')}).`);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  return { st, setSt, pick, run };
}
type DataToolsState = ReturnType<typeof useDataToolsState>;

export function DataTools() {
  const s = useDataToolsState();
  const { pick } = s;
  return (
    <>
      <h2>Workspace data</h2>
      <p className="hint">
        Download everything — records, log, trash and versions — as one JSON file, or import such a file into this
        workspace.
      </p>
      <div className="vrow">
        <a className="btn sm" href="/api/admin/export.json" download>
          Download JSON
        </a>
        <label className="btn sm ghost filebtn">
          Import JSON…
          <input
            type="file"
            accept=".json,application/json"
            onChange={e => {
              pick(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </label>
      </div>
      <ImportReport s={s} />
    </>
  );
}

/** result of the import check and the import button */
function ImportReport({ s }: { s: DataToolsState }) {
  const { st, setSt, run } = s;
  return (
    <>
      {st && (
        <div className="imprep">
          <p>
            <b>{st.name}</b> — {st.rep.ok ? 'passed the check' : 'did not pass the check'}
          </p>
          <p className="hint">
            {Object.entries(st.rep.counts)
              .filter(([, n]) => n)
              .map(([c, n]) => `${c} ${n}`)
              .join(' · ') || 'no records'}
          </p>
          {st.rep.errors.length > 0 && (
            <ul className="checks">
              {st.rep.errors.map((x, i) => (
                <li key={i} className="lv-FAIL">
                  <b>FAIL</b> {x}
                </li>
              ))}
            </ul>
          )}
          {st.rep.warnings.length > 0 && (
            <ul className="checks">
              {st.rep.warnings.map((x, i) => (
                <li key={i} className="lv-WARN">
                  <b>WARN</b> {x}
                </li>
              ))}
            </ul>
          )}
          <div className="vrow">
            <button type="button" className="btn sm ghost" onClick={() => setSt(null)}>
              Cancel
            </button>
            {st.rep.ok && (
              <button type="button" className="btn sm pri" onClick={run}>
                Import…
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
