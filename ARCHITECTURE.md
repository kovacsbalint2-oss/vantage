# Architecture

Vantage is one Node process serving a React app and a JSON API, with its data in a single SQLite file. This page
describes how a change travels through the system, where each rule lives, and which trade-offs were made on purpose.
The reasons behind the larger choices are in [`docs/adr`](docs/adr).

```
Browser (React 19, Vite)                      Server (Node 22+/24, Fastify 5)                   Volume (DATA_DIR)
┌──────────────────────────┐   JSON/HTTPS   ┌───────────────────────────────────────┐        ┌────────────────────┐
│ views → api.ts           │ ─────────────▶ │ http.ts   CSP, same-origin, limits    │        │ vantage.db (SQLite)│
│   local copy of the data │                │ routes/*  auth, records, AI, Jira …   │        │ snapshots/*.json.gz│
│   three-way merge base   │ ◀───────────── │ store.ts  rev, merge, log, feed       │ ─────▶ │ users.json         │
│   batch = one transaction│   SSE events   │   schema check · links · migrations   │        └────────────────────┘
└──────────────────────────┘                │ persist-sqlite.ts / persist-json.ts   │         BACKUP_COPY_DIR (copy)
                                            └───────────────────────────────────────┘
                     AI provider (Anthropic / OpenAI-compatible) and Jira Cloud are called by the server only.
```

## Packages

| Package | Holds | Depends on |
| --- | --- | --- |
| `shared` | types, the pure planning rules (impact of a move, decision deadlines, PI goals, merge), record schemas (`shared/schema`) | zod |
| `server` | HTTP API, store and persistence, AI and Jira adapters, exports, seed data | shared, Fastify |
| `web` | the React app; `web/src/demo` runs the server code in the browser for the sandbox | shared, React |

The rules in `shared` are plain functions without I/O. Client, server and tests call the same code, so what the UI
previews (for example the impact of moving an item) is what the server does.

## The life of a write

1. **The client** keeps a copy of the data. For an edit it sends the fields it changes and the values it saw for them
   (`base`), plus the record's revision (`Patch`).
2. **`http.ts`** refuses cross-site writes (the `Origin` must match the host), applies rate limits to AI and sign-in,
   and limits the body size (larger only for the import).
3. **The route** checks the role (`auth.ts`): reader, editor, admin; in open mode the editor gives a name, which goes
   into the log. Every record route goes through `store.batch`, so a write and its follow-ups are one transaction.
4. **`store.ts`** merges field by field (`shared/src/merge.ts`). A field someone else changed in the meantime is a
   conflict (409, with both values); different fields merge. The merged record is checked against its schema (422 if
   it does not fit). Then:
   - the revision goes up, concepts and the strategy keep the previous version;
   - the change goes to the log with author, fields (from → to) and reason;
   - the change feed gets a sequence number and is pushed to every open client (server-sent events);
   - follow-up writes keep links consistent (`links.ts`): concept elements name only member items, a deleted item
     leaves prerequisites, concept elements and PI goals.
   If any step of a batch fails, the whole batch is undone in memory, versions included.
5. **The persistence** writes the change set as one SQLite transaction touching only the changed rows
   (`persist-sqlite.ts`). The store keeps the working set in memory for fast reads; SQLite is the durable copy.
   Readiness (`/readyz`) turns red if a write fails, and the next write retries it.

## Data

- **Records**: one row per record (`records(col, id, data)`), each with `id`, `rev`, `createdAt/By`, `updatedAt/By`.
  The shape of each collection is in `shared/src/schema.ts`; extra fields are allowed so data stays forward-compatible.
- **Log, trash, versions, change feed**: their own tables. The whole log is kept; the newest 20,000 entries are in
  memory. The change feed survives a restart, so clients resume instead of reloading.
- **Schema version and migrations**: the data carries `v`. On start, after a restore and after an import, the store
  runs the numbered steps in `server/src/migrations.ts` that the data has not had, after keeping a copy of the data.
- **Snapshots**: the export format (JSON), gzip-compressed, twice a day and before every restore, import and
  migration; read back after writing and copied to `BACKUP_COPY_DIR` when set. Retention: `SNAPSHOT_KEEP` daily
  snapshots, 20 of every other kind.
- **Export and import**: `GET /api/admin/export.json` is the whole workspace in a documented format; an import is
  checked record by record against the schemas before it replaces anything, and a snapshot is taken first.

## Planning model

- **Strategy** (vision, measurable goals, principles, non-goals) is one record; every roadmap item names the goal it
  serves or carries a recorded exception.
- **Roadmap items** sit in a quarter and in lanes; prerequisites and paired marketable moments drive the impact of
  a move (`shared/src/impact.ts`).
- **Concepts** group items into service elements and deliverables; a deliverable's period is computed from its items.
- **Decisions** are due the quarter before the earliest unfinished item they block (`shared/src/rules.ts`).
- **PI goals** belong to a planning interval, which is a roadmap quarter; a PI may carry its own start and end dates
  (`pis`). An item serves at most one goal per PI, enforced on the server.

## AI

The AI only proposes. Every call carries the strategy; answers come back as drafts that stay marked until a person
accepts them, or as proposals an admin applies item by item. Keys live on the server; the browser never sees them.
Prompts and per-task guards are in `server/src/ai.ts` and `ai-after.ts`.

## Security

- Content Security Policy without inline scripts, `frame-ancestors 'none'`, and the usual helmet headers.
- Cookies are `httpOnly`, `sameSite=strict`, `secure` behind TLS (`SECURE_COOKIE=true`); writes from another origin
  are refused.
- Accounts mode: scrypt password hashes, sessions bound to a version number (a password change ends them), lockout
  after five failures, rate-limited sign-in.
- Open mode trusts the network it runs in: anyone who reaches the server reads, and the editor's name is self-declared.
  Put it behind your own sign-in when others can reach it.

## Operations

`/healthz` (liveness), `/readyz` (data loaded, last write stored), `/metrics` (Prometheus, behind a token), JSON logs on
stdout with cookies and names redacted. The container runs as a non-root user and has a `HEALTHCHECK`.

## Known limits

- One process and one SQLite file: fine for a product organisation, not for many replicas. The store's persistence
  interface is the seam for PostgreSQL if that is ever needed.
- The client loads the whole workspace at start; this is comfortable into the tens of thousands of records.
- Open mode has no identity; use accounts mode or a reverse proxy with SSO.
