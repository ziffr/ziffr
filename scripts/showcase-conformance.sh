#!/bin/bash
# Proves a Showcase on a local stack, end to end (spec 0098 ticket 13): starts the web app on 3000 (built once, reused),
# runs scripts/showcase-conformance.mjs (check, apply, verify, then every made-up person signs in in a browser and what the
# screens show is compared with the file), and stops the app again. Exit 1 on any difference.
#
#   scripts/showcase-conformance.sh <showcase folder> <supabase workdir> <api url> [harness flags]
#   e.g. scripts/showcase-conformance.sh docs/guides/examples/showcases/fund ~/.claude/ziffr-dbtest/featdir2 http://127.0.0.1:57421 --json
#
# The stack must already run, with ZIFFR_SHOWCASES and ZIFFR_OFFERS on and the person given by --as (default
# sara@northwind.example) an installation admin; the harness reads the stack's keys from `supabase status`.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FOLDER=${1:?showcase folder}; WORKDIR=${2:?supabase workdir}; API=${3:?api url}; shift 3
JSON=$(supabase status -o json --workdir "$WORKDIR" 2>/dev/null)
key() { echo "$JSON" | python3 -c "import sys,json; print(json.load(sys.stdin)['$1'])"; }
export NEXT_PUBLIC_SUPABASE_URL=$API SUPABASE_URL=$API
export NEXT_PUBLIC_SUPABASE_ANON_KEY=$(key ANON_KEY) SUPABASE_ANON_KEY=$(key ANON_KEY) SUPABASE_SERVICE_ROLE_KEY=$(key SERVICE_ROLE_KEY)
export ZIFFR_SHOWCASES=true ZIFFR_OFFERS=true ZIFFR_SITE_URL=http://localhost:3000
cd "$ROOT"
"$ROOT/scripts/showcase-conformance-app.sh" start "$WORKDIR" "$API"
trap '"$ROOT/scripts/showcase-conformance-app.sh" stop' EXIT
node scripts/showcase-conformance.mjs "$FOLDER" "$@"
