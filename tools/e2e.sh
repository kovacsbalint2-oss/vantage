#!/usr/bin/env bash
# Browser tests: every suite against a fresh server with the sample workspace, then the in-browser sandbox.
# Needs a built app (npm run build && npm run build:demo -w web) and Playwright's Chromium (npx playwright install chromium).
set -uo pipefail
cd "$(dirname "$0")/.."
PORT=${PORT:-8093}
fail=0
run() {
  local suite=$1
  shift
  local d
  d=$(mktemp -d)
  env DATA_DIR="$d" SEED=1 ADMIN_PASSWORD=test SESSION_SECRET=e2e PORT="$PORT" LOG_LEVEL=warn "$@" node server/dist/index.js >"$d/server.log" 2>&1 &
  local pid=$!
  for _ in $(seq 1 50); do curl -sf "http://localhost:$PORT/healthz" >/dev/null && break; sleep 0.2; done
  if node "tests/e2e/$suite.mjs" "http://localhost:$PORT" >"$d/out.txt" 2>&1 && ! grep -q '^FAIL' "$d/out.txt"; then
    echo "✓ $suite ($(grep -c '^ok' "$d/out.txt") checks)"
  else
    echo "✗ $suite"
    cat "$d/out.txt" "$d/server.log"
    fail=1
  fi
  kill "$pid"
  wait "$pid" 2>/dev/null
  rm -rf "$d"
}
for s in smoke phase2 phase3 phase4 phase5; do run "$s" AI_PROVIDER=mock AI_SCRIPT=demo/ai-script.json; done
run accounts AUTH_MODE=accounts ADMIN_EMAIL=boss@example.com ADMIN_PASSWORD=admin-password
node tools/fake-jira.mjs 8096 &
jira=$!
sleep 0.5
run jira JIRA_BASE_URL=http://localhost:8096 JIRA_EMAIL=x JIRA_API_TOKEN=x JIRA_PROJECT=EV
kill "$jira"
if node tests/e2e/demo.mjs "file://$PWD/web/dist-demo/sandbox.html" >/tmp/vantage-demo.txt 2>&1 && ! grep -q '^FAIL' /tmp/vantage-demo.txt; then
  echo "✓ sandbox ($(grep -c '^ok' /tmp/vantage-demo.txt) checks)"
else
  echo "✗ sandbox"
  cat /tmp/vantage-demo.txt
  fail=1
fi
exit $fail
