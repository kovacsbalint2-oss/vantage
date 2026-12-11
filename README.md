# Vantage

[![CI](https://github.com/kovacsbalint2-oss/vantage/actions/workflows/ci.yml/badge.svg)](https://github.com/kovacsbalint2-oss/vantage/actions/workflows/ci.yml) [![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

Strategy-driven product roadmap for teams. One shared workspace holds the strategy, the roadmap of capabilities, service concepts, decisions and dependencies; every view and export is computed from these records. AI proposes, people decide.

![Roadmap](docs/roadmap.png)

| | |
|---|---|
| ![Strategy map](docs/strategy.png) | ![Concept with mockup](docs/concept.png) |

## What it does

- **Strategy as the guardrail.** Vision, goals with measures, principles and non-goals. Every roadmap item shows the goal it serves; anything off strategy needs a recorded reason.
- **Roadmap that explains itself.** Drag an item to another quarter and Vantage asks why and shows what moves with it. Dependencies, decisions and external dependencies flag timing problems by rule.
- **Concepts, decisions, dependencies.** Service concepts with KPIs, mockups and a one-pager; decisions with a deadline counted back from delivery; external dependencies with exposure set by a person.
- **AI that proposes.** Optional, server-side, your own key: spec writer, splitter, legal assessment, decision preparation, PI scope, dependency finder and more. Nothing changes without a person; rejected answers teach the feature's guideline.
- **Your data.** One JSON file on your server, a change log, trash, snapshots, full export and checked import. Jira Cloud sync both ways.

See [CHANGELOG.md](CHANGELOG.md) for the full list.

## Quick start

With Docker (image built from each release):

```bash
docker run -p 8080:8080 -v vantage-data:/data \
  -e ADMIN_PASSWORD='choose-a-password' -e SESSION_SECRET="$(openssl rand -hex 32)" \
  ghcr.io/kovacsbalint2-oss/vantage:latest
```

From source (Node 22):

```bash
git clone https://github.com/kovacsbalint2-oss/vantage.git && cd vantage
npm ci && npm run build
cp .env.example .env   # set ADMIN_PASSWORD and SESSION_SECRET
node --env-file=.env server/dist/index.js
```

Open http://localhost:8080. An empty data directory starts with a sample workspace (a fictional EV-charging company); set `SEED=none` to start empty. Development: `npm run dev -w server` (port 8080) and `npm run dev -w web` (Vite, proxies `/api`).

## Browser sandbox

`npm run build:demo -w web` builds `web/dist-demo/`: the full app with the sample workspace, running entirely in the browser.
The server's routes and store run inside the page (`web/src/demo/`), so any static host can serve it. AI and Jira are off, the visitor is an admin, and a reload starts over.
Browser test: open or serve `web/dist-demo/sandbox.html` (one self-contained file) and run `node tests/e2e/demo.mjs <its URL>`.

## Sign-in

| `AUTH_MODE` | Who can do what |
|---|---|
| `open` (default) | Anyone who reaches the server reads; with `WRITE_ACCESS=all` they also edit after giving a name (`WRITE_ACCESS=admin`: read only). Admin rights after **Admin login** with `ADMIN_PASSWORD`. Put the server behind your own sign-in if it is reachable by others. |
| `accounts` | Everyone signs in with e-mail and password. The first admin comes from `ADMIN_EMAIL` and `ADMIN_PASSWORD`; admins create accounts (reader, editor, admin) under **Admin → Accounts**, reset passwords and disable accounts. Temporary passwords must be replaced at the first sign-in; five wrong passwords lock an address for five minutes. Accounts are kept in `DATA_DIR/users.json`, apart from the workspace data. |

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

## Operations

| Variable | Meaning |
| --- | --- |
| `STORAGE` | `sqlite` (default; `DATA_DIR/vantage.db`, Node's built-in SQLite) or `json` (one `data.json`, for small setups). A `data.json` from an older version is imported on first start and kept as `data.json.imported`. |
| `SNAPSHOT_KEEP` | daily snapshots kept (default 30); other kinds keep their 20 newest |
| `BACKUP_COPY_DIR` | a second volume that receives a copy of every snapshot |
| `LOG_LEVEL` | `info` (default), `debug`, `warn`, `error`; JSON logs on stdout, cookies and names redacted |
| `METRICS_TOKEN` | enables `GET /metrics` (Prometheus) with `Authorization: Bearer <token>` |

- `GET /healthz` — the process answers. `GET /readyz` — the data is loaded and the last write reached the disk (503 otherwise); the container's `HEALTHCHECK` uses it.
- The API is described in OpenAPI 3.1 at `/api/openapi.json` ([`docs/openapi.json`](docs/openapi.json)), generated from the same schemas the server enforces.
- How it fits together, and why: [`ARCHITECTURE.md`](ARCHITECTURE.md) and the decision records in [`docs/adr`](docs/adr).

## Roles

| Role | Who | Can |
|---|---|---|
| Editor | open mode: everyone, when `WRITE_ACCESS=all` (default); accounts mode: by role | see and change everything; gives a name before the first change, the name goes into the log |
| Reader | open mode: everyone, when `WRITE_ACCESS=admin`; accounts mode: by role | see everything, change nothing |
| Admin | after **Admin login** (open mode) or by account role | everything an editor can, plus approving proposals, AI features, snapshots, restore, export and import, accounts, deleting from the trash for good |

The server checks every write; hiding a button is never the only protection.

## Data

- `DATA_DIR/vantage.db` (SQLite, WAL): each change is one transaction over the rows it touched, with the full log and a durable change feed. `DATA_DIR/snapshots/` holds gzip-compressed snapshots twice a day, manual ones, and one before every restore, import and migration; each is read back after writing.
- Every record is checked against its schema (`shared/src/schema.ts`) on write, restore and import. The data carries a schema version; numbered migrations (`server/src/migrations.ts`) bring older data forward and keep a copy of what was there.
- Writes that belong together (a delete with its links, a split, a move with its dependents) are one transaction: all succeed or none does. Links between records are kept consistent on write (`server/src/links.ts`).
- Every write is versioned. Two people changing different fields of the same record are merged; the same field changed differently asks which value stays.
- Every change is logged with author, time, changed fields (from → to) and reason. A quarter change needs a reason and shows the impact on dependent items and paired marketable moments first.
- Deleted records go to the trash and can be restored.
- Clients receive every change as it happens (server-sent events), and fall back to polling when the stream drops.
- Concepts and the strategy keep their earlier versions; restoring one creates a new version.
- A deliverable’s period is computed from the capabilities bound to it; it cannot be typed over.
- A decision is needed by the end of the quarter before delivery starts (the earliest unfinished item linked to it or its concept); a fixed latest date overrides this. Lateness and priority are computed by rules (`shared/src/rules.ts`, tested).
- Larger changes, such as a delay scenario of a decision, become proposals; an admin applies them item by item, rejects them, or undoes an applied one.

## Tests

```bash
npm test                                   # unit and API tests (vitest)
npm run e2e                                # every browser suite against fresh servers, then the sandbox (build first)
npm run openapi                            # rewrite docs/openapi.json after an API or schema change
node tests/e2e/smoke.mjs http://localhost:8080   # browser smoke test (needs playwright)
node tests/e2e/phase2.mjs http://localhost:8080  # concepts, decisions, proposals, map (fresh sample data, ADMIN_PASSWORD=test)
node tests/e2e/phase3.mjs http://localhost:8080  # AI features, PI scope, guidelines, admin tools (also AI_PROVIDER=mock)
node tests/e2e/phase4.mjs http://localhost:8080  # external dependencies, mockups, one-pager, concept from text, derive
node tests/e2e/phase5.mjs http://localhost:8080  # JSON export/import, concept HTML export
node tests/e2e/jira.mjs   http://localhost:8080  # Jira sync against tools/fake-jira.mjs (see the file header)
node tests/e2e/accounts.mjs http://localhost:8080 # AUTH_MODE=accounts (see the file header)
```

Coverage: `npm run coverage` (unit and API tests: rules, server, web data layer) and `npm run coverage:e2e` (builds an instrumented web bundle, runs every browser test and reports which parts of the web app they reach; needs Playwright).

## Contributing

Issues and pull requests are welcome — see [CONTRIBUTING.md](CONTRIBUTING.md), the [code of conduct](CODE_OF_CONDUCT.md) and the [security policy](SECURITY.md).

## License

Vantage is open source under the [Apache License 2.0](LICENSE). Copyright 2026 The Vantage authors.

## Releases

Push a tag like `v0.1.0`: the release workflow runs the tests, publishes the Docker image to `ghcr.io/kovacsbalint2-oss/vantage` and creates a GitHub release with the notes from CHANGELOG.md.
