#!/usr/bin/env bash
# Measures how much of the web app the browser tests exercise: builds an instrumented bundle,
# runs every browser test against a fresh sample workspace, and prints the istanbul report.
# Needs Playwright (NODE_PATH pointing at it) and a built server: npm run build first.
set -u
cd "$(dirname "$0")/.."
OUT=.nyc_output; rm -rf "$OUT" coverage-e2e; mkdir -p "$OUT"
COVERAGE=1 npx vite build web --logLevel error >/dev/null
PORT=8093; fail=0
run() { # $1 test, rest: extra env
  local t=$1; shift; local d; d=$(mktemp -d)
  env DATA_DIR="$d" SEED=1 ADMIN_PASSWORD=test SESSION_SECRET=x WEB_DIR=web/dist-coverage PORT=$PORT "$@" node server/dist/index.js >/dev/null 2>&1 &
  local pid=$!; sleep 2
  E2E_COVERAGE_DIR="$OUT" node "tests/e2e/$t.mjs" "http://localhost:$PORT" >"$d/out.txt" 2>&1 || true
  echo "$t: $(grep -c '^ok' "$d/out.txt") ok, $(grep -c '^FAIL' "$d/out.txt") failed"; grep -q '^FAIL' "$d/out.txt" && fail=1
  kill $pid 2>/dev/null; wait $pid 2>/dev/null; rm -rf "$d"
}
for t in smoke phase2 phase3 phase4 phase5; do run $t AI_PROVIDER=mock; done
run accounts AUTH_MODE=accounts ADMIN_EMAIL=boss@example.com ADMIN_PASSWORD=admin-password
node tools/fake-jira.mjs 8096 & J=$!; sleep 0.5
run jira JIRA_BASE_URL=http://localhost:8096 JIRA_EMAIL=x JIRA_API_TOKEN=x JIRA_PROJECT=EV
kill $J 2>/dev/null
npx nyc report --temp-dir "$PWD/$OUT" --report-dir "$PWD/coverage-e2e" --reporter=text-summary --reporter=text --cwd web
exit $fail
