# Vantage

[![CI](https://github.com/kovacsbalint2-oss/vantage/actions/workflows/ci.yml/badge.svg)](https://github.com/kovacsbalint2-oss/vantage/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

Strategy-driven product roadmap for teams. One shared workspace holds the strategy, the roadmap of capabilities, service concepts, decisions and dependencies; every view and export is computed from these records. AI proposes, people decide.

This is the TypeScript client–server version (Node + React). It is built in phases:

| Phase | Scope | State |
|---|---|---|
| 1 | Server, shared data store with field-level merge, roles, log, trash, snapshots, Roadmap (delivery grid), capability details, search, admin | **done** |
| 2 | Strategy map and editing; roadmap views (strategic, discovery, service timeline); concepts (six tabs, deliverables bound to capabilities with computed periods, shifting with impact, versions, delete with a summary); decisions (register, decision roadmap with deadline rule, questions to decide, preparation, recording, delay scenarios, clean-up suggestions); proposals with admin approval and undo; concept dependency map | **done** |
| 3 | AI through the server (capability writer, splitter, legal assessment, per-field change, decision preparation and roadmap update proposals, PI input scope, marketable moments, dependency finder, AI guidelines with team feedback); PI scope export (Confluence, Word, PDF); executive HTML export behind an integrity check; Jira export and import; What’s new and Help | **done** |
| 4 | External dependencies with exposure and timing conflicts; mockup generator with an attachable design system; one-pager (rules or AI) with box template; new concept from a text; capabilities derived from a goal; agent spec export; off-strategy exceptions | **done** |
| 5 | Workspace JSON export and checked import (snapshot first, undoable); concept HTML export (single or all) | **done** |
| 6 | Jira two-way sync: prerequisites as “Blocks” links, status from Jira, three-way title merge with conflicts a person resolves, optional automatic sync | **done** |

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

## AI and Jira

AI runs on the server only, for admins. Every answer is a proposal a person reviews; accepted AI text stays marked until someone marks it reviewed or discards it (the previous value is kept). Green legal status is never suggested. Rejected answers ask for a reason; the feedback goes to the feature's guideline and is sent with its next calls.

| Variable | Meaning |
|---|---|
| `AI_PROVIDER` | `anthropic`, `openai` (any OpenAI-compatible endpoint), `mock` (fixed sample answers, for tests) or empty (AI off) |
| `AI_SCRIPT` | with `AI_PROVIDER=mock`: a JSON file of fixed replies per task (see `demo/ai-script.json`), for demos and recordings |
| `AI_API_KEY`, `AI_MODEL`, `AI_BASE_URL` | key, model (default `claude-sonnet-5-5`), endpoint for the OpenAI-compatible provider |
| `JIRA_BASE_URL`, `JIRA_EMAIL`, `JIRA_API_TOKEN`, `JIRA_PROJECT`, `JIRA_ISSUE_TYPE` | Jira Cloud connection; without them the Jira tools say Jira is not configured |
| `JIRA_SYNC_MINUTES` | sync both ways every n minutes (0 or empty: only on demand) |
| `JIRA_LINK_TYPE` | issue link type for prerequisites (default `Blocks`) |

Tested with the mock provider and a fake Jira server only; check a real model and a real Jira project before relying on them.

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
node tests/e2e/phase3.mjs http://localhost:8080  # AI features, PI scope, guidelines, admin tools (also AI_PROVIDER=mock)
node tests/e2e/phase4.mjs http://localhost:8080  # external dependencies, mockups, one-pager, concept from text, derive
node tests/e2e/phase5.mjs http://localhost:8080  # JSON export/import, concept HTML export
node tests/e2e/jira.mjs   http://localhost:8080  # Jira sync against tools/fake-jira.mjs (see the file header)
```

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md), the [code of conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md).

## License

Vantage is open source under the [Apache License 2.0](LICENSE). Copyright 2026 The Vantage authors.
