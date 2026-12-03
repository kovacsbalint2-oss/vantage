# Vantage

Strategy-driven product roadmap for teams. One shared workspace holds the strategy, the roadmap of capabilities, service concepts, decisions and dependencies; every view and export is computed from these records. AI proposes, people decide.

This is the TypeScript client–server version (Node + React). It is built in phases:

| Phase | Scope | State |
|---|---|---|
| 1 | Server, shared data store with field-level merge, roles, log, trash, snapshots, Roadmap (delivery grid), capability details, search, admin | **done** |
| 2 | Strategy map and editing; roadmap views (strategic, discovery, service timeline); concepts (six tabs, deliverables bound to capabilities with computed periods, shifting with impact, versions, delete with a summary); decisions (register, decision roadmap with deadline rule, questions to decide, preparation, recording, delay scenarios, clean-up suggestions); proposals with admin approval and undo; concept dependency map | **done** |
| 3 | AI through the server (capability writer, splitter, decision preparation and roadmap updates, PI Input Scope, marketable moment refresh, skills and feedback), exports (executive HTML without JS, concept HTML), Jira | next |

## Run

```bash
npm install
npm run build
cp .env.example .env   # set ADMIN_PASSWORD and SESSION_SECRET
node --env-file=.env server/dist/index.js
```

Open http://localhost:8080. An empty data directory starts with a sample workspace (a fictional EV-charging company); set `SEED=none` to start empty.

Development: `npm run dev -w server` (port 8080) and `npm run dev -w web` (Vite, proxies `/api`).

Docker: `docker build -t vantage . && docker run -p 8080:8080 -v vantage-data:/data -e ADMIN_PASSWORD=… -e SESSION_SECRET=… vantage`

## Roles

| Role | Who | Can |
|---|---|---|
| Editor | everyone, when `WRITE_ACCESS=all` (default) | see and change everything; gives a name before the first change, the name goes into the log |
| Reader | everyone, when `WRITE_ACCESS=admin` | see everything, change nothing |
| Admin | after **Admin login** | everything an editor can, plus snapshots, restore, full export, deleting from the trash for good |

The server checks every write; hiding a button is never the only protection.

## Data

- `DATA_DIR/data.json`, written atomically; `DATA_DIR/snapshots/` holds a daily snapshot, manual ones and one before every restore.
- Every write is versioned. Two people changing different fields of the same record are merged; the same field changed differently asks which value stays.
- Every change is logged with author, time, changed fields (from → to) and reason. A quarter change needs a reason and shows the impact on dependent items and paired marketable moments first.
- Deleted records go to the trash and can be restored.
- Clients poll a change feed every few seconds, so everyone sees the others’ changes.
- Concepts and the strategy keep their earlier versions; restoring one creates a new version.
- A deliverable’s period is computed from the capabilities bound to it; it cannot be typed over.
- A decision is needed by the end of the quarter before delivery starts (the earliest unfinished item linked to it or its concept); a fixed latest date overrides this. Lateness and priority are computed by rules (`shared/src/rules.ts`, tested).
- Larger changes, such as a delay scenario of a decision, become proposals; an admin applies them item by item, rejects them, or undoes an applied one.

## Tests

```bash
npm test                                   # unit and API tests (vitest)
node tests/e2e/smoke.mjs http://localhost:8080   # browser smoke test (needs playwright)
node tests/e2e/phase2.mjs http://localhost:8080  # concepts, decisions, proposals, map (fresh sample data, ADMIN_PASSWORD=test)
```
