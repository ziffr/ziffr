#!/bin/bash
# Helper of the Showcase conformance run (spec 0098 ticket 13): builds this checkout's web app once and serves it on port 3000
# against a local Supabase stack, then (with `stop`) stops it again. It never touches a stack; it only needs the stack's address
# and its keys, which it reads from `supabase status` of the work directory you name.
#
#   scripts/showcase-conformance-app.sh start <supabase workdir> <api url>     # e.g. ~/.claude/ziffr-dbtest/featdir2 http://127.0.0.1:57421
#   scripts/showcase-conformance-app.sh stop
#
# One app only: it refuses to start while something else listens on 3000. A build takes minutes and about 3 GB, so it is
# skipped when the build in apps/web/.next is newer than the newest source file of apps/web, packages/core and packages/showcase
# (`showcase build-state` decides); a change in the core or the kit rebuilds it. REBUILD=1 forces a build.
set -eu
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
LOG="${CONFORMANCE_LOG:-/tmp/showcase-conformance-app.log}"
case "${1:-}" in
  stop)
    lsof -tiTCP:3000 -sTCP:LISTEN | xargs -r kill || true
    echo "App on 3000 stopped."
    ;;
  start)
    WORKDIR=${2:?supabase workdir}; API=${3:?api url}
    if lsof -iTCP:3000 -sTCP:LISTEN >/dev/null 2>&1; then echo "Something already listens on 3000: refusing (one app only)."; exit 2; fi
    JSON=$(supabase status -o json --workdir "$WORKDIR" 2>/dev/null)
    key() { echo "$JSON" | python3 -c "import sys,json; print(json.load(sys.stdin)['$1'])"; }
    export NEXT_PUBLIC_SUPABASE_URL=$API SUPABASE_URL=$API
    export NEXT_PUBLIC_SUPABASE_ANON_KEY=$(key ANON_KEY) SUPABASE_ANON_KEY=$(key ANON_KEY) SUPABASE_SERVICE_ROLE_KEY=$(key SERVICE_ROLE_KEY)
    export NEXT_TELEMETRY_DISABLED=1 ZIFFR_SITE_URL=http://localhost:3000
    cd "$ROOT"
    if OUT=$(node scripts/showcase.mjs build-state 2>/dev/null); then FRESH=1; else FRESH=0; fi
    STATE=$(printf '%s\n' "$OUT" | tail -n 1)
    if [ "${REBUILD:-}" = "1" ] || [ "$FRESH" = 0 ]; then
      case "$STATE" in
        *"not built"*) echo "building the app (not built yet; minutes)..." ;;
        *) echo "rebuilding the app (core changed; minutes): ${STATE#stale: }" ;;
      esac
      NODE_OPTIONS=--max-old-space-size=8192 pnpm --filter @ziffr/web build >"$LOG" 2>&1 || { tail -20 "$LOG"; exit 1; }
    fi
    cd apps/web
    nohup node ./node_modules/next/dist/bin/next start -p 3000 >>"$LOG" 2>&1 &
    for _ in $(seq 1 60); do curl -s -o /dev/null http://localhost:3000/login && { echo "App is up on 3000."; exit 0; }; sleep 1; done
    echo "App did not come up; see $LOG"; exit 1
    ;;
  *) echo "usage: $0 start <workdir> <api url> | stop"; exit 2 ;;
esac
