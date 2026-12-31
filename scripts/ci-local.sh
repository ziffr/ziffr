#!/usr/bin/env bash
# `pnpm ci:local`: everything CI checks (.github/workflows/ci.yml), on this machine, against the local Supabase that
# `pnpm prototype` (or `supabase start`) already runs. Run it before pushing: GitHub Actions minutes are counted, local
# runs are not. Steps whose tool is not installed (gitleaks, vale) are skipped with a note; CI still runs them.
# `--quick` leaves out the database, the app build, the SDK and MCP tests, the slide check and the phone check.
set -euo pipefail
cd "$(dirname "$0")/.."

quick=false
[ "${1:-}" = "--quick" ] && quick=true
step() { printf '\n\033[1m== %s\033[0m\n' "$1"; }

step "Types, lint, unit tests"
pnpm typecheck
pnpm lint
pnpm test

step "Code health: nothing unused, duplication and complexity under their ceilings"
pnpm health
pnpm check:published

step "Calculations against the reference, full strength (when a calculation path changed)"
# The paths are listed once, in .github/calculation-paths.txt; CI's `numbers` job reads the same file.
if .github/scripts/calculation-paths-touched.sh origin/main; then pnpm --filter @ziffr/core test:numbers; fi

if ! $quick; then
  step "Mutation testing of the calculation modules this change touches"
  changed=$(.github/scripts/mutation-changed.sh origin/main)
  # With the results of an earlier local run (pnpm --filter @ziffr/core test:mutation), only changed lines are tested.
  if [ -n "$changed" ]; then pnpm --filter @ziffr/core exec stryker run --incremental --mutate "$changed"; else echo "No calculation module changed."; fi
fi

if ! $quick; then
  step "The deck slides in a headless browser (needs: pnpm --filter @ziffr/web exec playwright install chromium-headless-shell)"
  pnpm --filter @ziffr/web test:slides
  step "The PowerPoint files of a deck against Microsoft's Open XML validator"
  if command -v dotnet >/dev/null; then bash scripts/pptx-validate.sh; else echo "dotnet not installed: skipped (brew install dotnet)"; fi
fi

if ! $quick; then
  step "Fresh-install test of the Docker image (docker/e2e-test.sh; builds the image, minutes)"
  if docker info >/dev/null 2>&1; then
    docker build -q -f docker/Dockerfile -t ziffr:candidate . >/dev/null && ZIFFR_IMAGE=ziffr:candidate sh docker/e2e-test.sh
  else echo "Docker not running: skipped"; fi
fi

step "Security"
if command -v gitleaks >/dev/null; then gitleaks git --redact --no-banner .; else echo "gitleaks not installed: skipped (brew install gitleaks)"; fi
pnpm audit --prod
node .github/scripts/client-imports.mjs
node .github/scripts/app-db-access.mjs
node .github/scripts/ignored-not-tracked.mjs

step "Prose"
if command -v vale >/dev/null; then vale --minAlertLevel=error docs/guides docs/user-guide docs/specs docs/security README.md CONTRIBUTING.md AGENTS.md SECURITY.md CHANGELOG.md; else echo "vale not installed: skipped (brew install vale)"; fi

step "Docs, user guide, release note and migrations (against origin/main)"
.github/scripts/docs-touched.sh
node .github/scripts/guide-touched.mjs
.github/scripts/release-note-present.sh
.github/scripts/migrations-add-only.sh

$quick && { echo; echo "Quick checks passed."; exit 0; }

step "Upgrade test: the last release's database with the demo and a trial, then this branch's migrations"
# Its own Supabase on other ports (564xx), so the local one keeps running.
UPGRADE_PORT_PREFIX="${UPGRADE_PORT_PREFIX:-564}" scripts/upgrade-test.sh

step "The core and the API against the local database"
# The database's port, not `supabase status`, which also fails when optional services are stopped.
nc -z 127.0.0.1 55422 2>/dev/null || { echo "Local Supabase is not running: start it with 'supabase start'."; exit 1; }
# The local Supabase's address and keys are fixed development values, not secrets. `supabase status` fails while a
# container's health check is slow (often under load), so it is asked again for up to a minute.
settings=""
for _ in $(seq 1 30); do
  settings="$( (supabase status -o json 2>/dev/null || true) | node -e 'const t = require("fs").readFileSync(0, "utf8"); try { const s = JSON.parse(t.slice(t.indexOf("{"))); if (s.API_URL && s.SERVICE_ROLE_KEY) for (const k of ["API_URL", "ANON_KEY", "SERVICE_ROLE_KEY"]) console.log(`export ${k}=${JSON.stringify(s[k])}`); } catch {}')"
  [ -n "$settings" ] && break
  sleep 2
done
[ -n "$settings" ] || { echo "Local Supabase does not answer: check 'supabase status'."; exit 1; }
eval "$settings"
# Never the real Marketplace from a check run (spec 0070).
export ZIFFR_MARKETPLACE_DEFAULT=off
export SUPABASE_URL="$API_URL" SUPABASE_SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" NEXT_PUBLIC_SUPABASE_URL="$API_URL" NEXT_PUBLIC_SUPABASE_ANON_KEY="$ANON_KEY"
pnpm --filter @ziffr/core test:db
pnpm --filter @ziffr/web test:db

step "The app, built and running, for the SDK, the MCP server and the feed kits"
# A separate build folder and port, so a running `pnpm dev` is left alone.
# `next build` adds the build folder's types to tsconfig.json; the file is put back as it was.
export NEXT_DIST_DIR=.next-ci PORT=3999
cp apps/web/tsconfig.json /tmp/ziffr-ci-tsconfig.json
NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @ziffr/web exec next build >/dev/null || { cp /tmp/ziffr-ci-tsconfig.json apps/web/tsconfig.json; exit 1; }
cp /tmp/ziffr-ci-tsconfig.json apps/web/tsconfig.json
(cd apps/web && node ./node_modules/next/dist/bin/next start -p "$PORT" > /tmp/ziffr-ci-app.log 2>&1 & echo $! > /tmp/ziffr-ci-app.pid)
# `next start` runs the app in a child process (next-server) that outlives its parent: stop whatever listens on the
# port as well, so no built app is left running after the checks.
trap 'kill "$(cat /tmp/ziffr-ci-app.pid)" 2>/dev/null || true; lsof -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null | xargs kill 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do curl -sf "http://localhost:$PORT/api/v1/openapi.json" >/dev/null && break; sleep 1; done
ZIFFR_TEST_URL="http://localhost:$PORT" pnpm --filter @ziffr/sdk test:app
ZIFFR_TEST_URL="http://localhost:$PORT" pnpm --filter @ziffr/mcp test:app
ZIFFR_TEST_URL="http://localhost:$PORT" pnpm --filter @ziffr/feed-kit test:app
ZIFFR_TEST_URL="http://localhost:$PORT" pnpm --filter @ziffr/feed-sql test:app
ZIFFR_TEST_URL="http://localhost:$PORT" pnpm --filter @ziffr/feed-usage test:app
# The Phone-first pages at phone width (spec 0055), on your demo as it is: CI resets its own first, yours is left alone.
pnpm --filter @ziffr/web exec playwright install chromium-headless-shell
ZIFFR_TEST_URL="http://localhost:$PORT" pnpm --filter @ziffr/web test:phone

echo; echo "Everything CI checks passed locally."
