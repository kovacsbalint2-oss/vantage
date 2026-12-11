# 0001 — One Node process, SQLite as the store

**Context.** Vantage is installed by product teams on their own infrastructure, often by someone who is not an
operator. The first versions kept everything in one JSON file and rewrote it on every change; at a few thousand items
a write took ~30–100 ms and blocked the server.

**Decision.** One Node process serves the app and the API. Data lives in SQLite through Node's built-in `node:sqlite`
(no native dependency), in WAL mode. The store keeps the working set in memory and hands each change set to a
`Persistence`, which writes only the changed rows in one transaction. JSON remains the export, snapshot and import
format, and a `json` persistence remains for the browser sandbox and very small setups.

**Consequences.** One file to back up; no database server to run. Writes are transactional and cheap; the log and the
change feed are durable. Horizontal scaling is not possible without replacing the persistence (the interface is the
seam). Node 22.13 or newer is required.
