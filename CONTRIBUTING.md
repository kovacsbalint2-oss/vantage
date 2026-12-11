# Contributing to Vantage

Thanks for helping. Vantage is a strategy-driven roadmap tool; contributions of code, tests, docs and bug reports are welcome.

## Before you start

- For anything larger than a small fix, open an issue first and describe the problem and the change you have in mind.
- Keep Vantage generic: no company-, sector- or country-specific content in the code, sample data or texts.

## Development

```bash
npm install
npm run build
npm run dev -w server   # API on :8080 (an empty data directory starts with the sample workspace)
npm run dev -w web      # Vite dev server, proxies /api
```

Checks a pull request must pass (CI runs the first three):

```bash
npm run typecheck
npm run build
npm test
# browser tests: every suite against a fresh server, then the in-browser sandbox (what CI runs)
npx playwright install chromium   # once
npm run build && npm run build:demo -w web && npm run e2e
# after an API or schema change
npm run openapi
```

Read [`ARCHITECTURE.md`](ARCHITECTURE.md) first; larger choices are explained in [`docs/adr`](docs/adr). A change to
the stored data shape needs a migration in `server/src/migrations.ts` with a test on data of the old shape.

## Principles the code follows

- **The server is the authority.** Every write is checked there; hiding a button is never the only protection.
- **Nothing is lost silently.** Writes are versioned and logged with author and reason; deletes go to the trash; field-level merge instead of last-write-wins.
- **AI proposes, people decide.** AI runs only on the server. Its output is always reviewed before it changes data, stays marked until reviewed, and never sets a green legal status or an exposure level by itself.
- **Every record has a schema.** `shared/src/schema.ts` is checked on every write, restore and import; the OpenAPI description is generated from it.
- **Rules are deterministic and tested.** Dates, deadlines, conflicts and priorities live in `shared/src` with unit tests.
- **Accessible and responsive.** Keyboard reachable, visible focus, no horizontal scroll at 390 px.

## Pull requests

- One topic per pull request; include tests for rules and API changes.
- Write user-facing text in plain English, sentence case.
- By contributing you agree that your contribution is licensed under the Apache License 2.0 (see LICENSE).
