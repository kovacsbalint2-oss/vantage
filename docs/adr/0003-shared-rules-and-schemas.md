# 0003 — Rules and schemas live in a shared package

**Context.** The UI previews consequences (impact of a move, decision deadlines, PI goal progress) that the server must
apply identically. Record shapes were TypeScript-only, so a faulty client could store malformed data.

**Decision.** Planning rules are pure functions in `@vantage/shared`, used by the client, the server and the tests.
Record schemas are zod schemas in `@vantage/shared/schema`; the server checks every write, restore and import against
them, and the OpenAPI description is generated from them.

**Consequences.** One implementation per rule, tested once. The schemas pin the fields code relies on and allow extra
fields, so older data and additive changes load; breaking changes need a migration.
