#!/usr/bin/env bash
# Pre-push verifier: runs only the checks that apply to what you changed, one PASS/FAIL/SKIP line each, exit 1 on any FAIL.
# Why: the same few things kept turning CI red after the push. This is `pnpm ci:local` cut down to the relevant part (owner rule:
# changed tests only, 2 workers at most, never whole suites). Repo only, no `gh`; labels and open pull requests are out of reach.
# A small change of Markdown documents only takes the SHORT PATH (scripts/short-path.mjs decides from the diff; --full refuses it).
#   scripts/verify-pr.sh [--db|--no-db] [--force] [--full] [--since <ref>] [--labels no-release-note,no-docs-needed]
# --db (default) runs the database tests once at the end through ~/.claude/ziffr-dbtest/dbtest.sh (it has a lock; set ZIFFR_DBTEST=dbtest2.sh to use the second stack and its own lock) when
# headroom.sh says there is room (or --force); --no-db only prints what it would have run. --since <ref> replaces the merge base.
# --labels (or env VERIFY_LABELS) names the labels the pull request WILL carry. CI waives two precheck steps for them: no-docs-needed
# waives 'Public surface changes come with docs', no-release-note waives 'Changes people use or run come with a release note'.
# When those are the ONLY failed precheck steps, they print as NOTE instead of FAIL; any other failed step stays a FAIL.
# Changed files = merge-base(origin/main, HEAD)...HEAD plus the working tree and untracked files.
# Check -> the CI failure it prevents:
#   gitleaks            a secret-looking literal (secret scan job)         tsc per package   type errors in the packages you touched
#   eslint (changed)    lint job, incl. complexity ceilings                pnpm health       knip / duplication ceiling (health job)
#   pnpm precheck       hygiene job: release note, guide chapter, docs, client imports, migration add-only + unique version,
#                       glossary, bookkeeping (api coverage, help index, route tiers, guide screens, demo read-only table)
#   regen-check         stale generated files                              client-imports    client component imports the database
#   core quick tests    workspace-day guard, demo gates, ways-out, error words (unit job)
#   migrations          version clash with origin/main, add-only, person-column erase rule   web quick tests   demo-changes walk, middleware
#   offered guards      offered/peer-standing visibility guards            showcase          package tests + only-ways-out guard
#   DB (end)            person-references, showcase-expiry, demo-final-guards, demo-read-only, changed *.db.test.ts
set -uo pipefail
cd "$(git rev-parse --show-toplevel)" || exit 2
db=1; force=0; full=0; since=""; labels="${VERIFY_LABELS:-}"
while [ $# -gt 0 ]; do
  case "$1" in
    --db) db=1 ;; --no-db) db=0 ;; --force) force=1 ;; --full) full=1 ;;
    --since) since="${2:-}"; shift ;;
    --labels) labels="${2:-}"; shift ;;
    *) echo "usage: $0 [--db|--no-db] [--force] [--full] [--since <ref>] [--labels a,b]"; exit 2 ;;
  esac
  shift
done
git fetch -q origin main 2>/dev/null || true
base=${since:-$(git merge-base origin/main HEAD)}
changed=$( { git diff --name-only "$base"; git ls-files -o --exclude-standard; } | sort -u | while read -r f; do [ -e "$f" ] && echo "$f"; done)
added=$(git diff --name-only --diff-filter=A "$base" | sort -u; git ls-files -o --exclude-standard)
has() { printf '%s\n' "$changed" | grep -Eq "$1"; }          # any changed file matches
list() { printf '%s\n' "$changed" | grep -E "$1" || true; }
fails=0; dbfiles=(); log=$(mktemp)
pass() { echo "PASS $1"; }
skip() { echo "SKIP $1: $2"; }
fail() { echo "FAIL $1"; fails=$((fails + 1)); }
note() { echo "NOTE $1"; }
run() { local name=$1; shift; if "$@" >"$log" 2>&1; then pass "$name"; else fail "$name"; tail -n 15 "$log" | sed 's/^/     /'; fi; }
exists() { local f; for f in "$@"; do [ -f "$f" ] && echo "$f"; done; }
echo "verify-pr: base $(git rev-parse --short "$base"), $(printf '%s\n' "$changed" | grep -c .) changed files"

# ALWAYS
if command -v gitleaks >/dev/null; then
  run "gitleaks (commits since base)" gitleaks git --no-banner --log-opts "$base..HEAD" .
  # No scan of the whole folder: `gitleaks dir .` ignores .gitignore, reads node_modules and build output (20+ CPU minutes on a busy machine), and a push sends only commits, which the line above covers. CI scans the whole history too.
  note "fake secrets in tests must contain 'fakekey' or be built from parts"
else skip gitleaks "not installed (brew install gitleaks)"; fi

# SHORT PATH: a small change of documents only (scripts/short-path.mjs, the same decision CI makes): the cheap steps, then stop.
# precheck still holds the guide chapter, release note, docs and glossary checks, so a screen change without its guide still fails.
if [ $full = 0 ]; then
  decision=$(node scripts/short-path.mjs "$base" --worktree 2>/dev/null || echo '{"short":false,"reason":"the decision script failed"}')
  if printf '%s' "$decision" | grep -q '"short":true'; then
    echo "verify-pr: SHORT PATH (documents only): $decision"
    precheck_short() { if pnpm precheck >"$log" 2>&1; then pass "pnpm precheck"; else fail "pnpm precheck"; tail -n 15 "$log" | sed 's/^/     /'; fi; }
    precheck_short
    skip "tsc, eslint, health, database" "documents only"
    rm -f "$log"
    [ $fails -eq 0 ] && echo "verify-pr: no FAIL (short path; CI runs the quick check and the unit tests, no label needed)." || echo "verify-pr: $fails FAIL."
    exit $((fails > 0))
  fi
  echo "verify-pr: full path: $(printf '%s' "$decision" | sed 's/^{//; s/}$//' | cut -c1-200)"
fi

for pkg in packages/core apps/web packages/showcase ee/*; do
  [ -f "$pkg/package.json" ] || continue
  hit=0; has "^$pkg/" && hit=1
  # A core change can break the web app and the extensions that call it.
  [ "$pkg" != packages/core ] && has '^packages/core/src/' && ! has "^$pkg/" && [ "$pkg" != packages/showcase ] && hit=1
  if [ $hit = 1 ]; then run "tsc $pkg" env NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=8192}" pnpm --dir "$pkg" exec tsc --noEmit; else skip "tsc $pkg" "no change"; fi
  files=$(list "^$pkg/.*\.(ts|tsx|mjs|js)$" | sed "s#^$pkg/##")
  # Only a package with a lint script is linted by CI (pnpm -r --if-present lint); the ee/ packages have none and no eslint of their own.
  if [ -n "$files" ] && grep -q '"lint"' "$pkg/package.json"; then
    # shellcheck disable=SC2086
    run "eslint $pkg" pnpm --dir "$pkg" exec eslint --no-warn-ignored $files
  fi
done
run "pnpm health (duplication ceiling)" pnpm health
precheck() {
  pnpm precheck >"$log" 2>&1 && { pass "pnpm precheck"; return; }
  local failed waived="" other=""
  failed=$(grep '^✗ ' "$log" | sed 's/^✗ //')
  while IFS= read -r step; do
    case "$step" in
      "Public surface changes come with docs") [[ ",$labels," == *,no-docs-needed,* ]] && waived="$waived no-docs-needed" || other=1 ;;
      "Changes people use or run come with a release note") [[ ",$labels," == *,no-release-note,* ]] && waived="$waived no-release-note" || other=1 ;;
      *) other=1 ;;
    esac
  done <<<"$failed"
  if [ -z "$other" ] && [ -n "$waived" ]; then
    note "pnpm precheck: only waived steps failed; the pull request MUST carry the label(s):$waived"
    pass "pnpm precheck (waived by --labels)"
  else fail "pnpm precheck"; tail -n 15 "$log" | sed 's/^/     /'; fi
}
precheck
if [ -x ~/.claude/ziffr-dbtest/regen-check.sh ]; then run "regen-check" bash ~/.claude/ziffr-dbtest/regen-check.sh
else skip regen-check "not installed here; run the generators in scripts/ (generate-reference-docs, generate-extensions, generate-included-packs) and commit"; fi
run "client-imports" node .github/scripts/client-imports.mjs

# Quick core tests (no database), one vitest run, 2 workers.
core_tests=$(cd packages/core && exists src/workspace-day.test.ts src/demo-changes.test.ts src/demo-metric-gates.test.ts src/demo-widget-gates.test.ts src/practice-ways-out.test.ts src/error-words.test.ts)
if has '^(packages/core|ee|apps/web|supabase)/'; then
  # shellcheck disable=SC2086
  run "core quick tests (workspace-day guard, demo gates, ways-out, error words)" pnpm --dir packages/core exec vitest run --maxWorkers=2 $core_tests
else skip "core quick tests" "no core, web, ee or supabase change"; fi

# Migrations
if has '^supabase/migrations/'; then
  vers=$(list '^supabase/migrations/' | sed 's#.*/##; s/_.*//')
  clash=""
  for v in $vers; do
    n=$(git ls-tree --name-only origin/main supabase/migrations/ | grep -c "/$v" || true)
    f=$(printf '%s\n' "$added" | grep "supabase/migrations/${v}_" || true)
    [ "$n" -gt 0 ] && [ -n "$f" ] && clash="$clash $v"
  done
  latest=$(git ls-tree --name-only origin/main supabase/migrations/ | sed 's#.*/##; s/_.*//' | sort | tail -1)
  [ -z "$clash" ] && pass "migration version unique vs origin/main (latest $latest)" || { fail "migration version clashes with origin/main:$clash"; }
  note "also check open pull requests for the same migration version (needs gh)"
  for f in $(printf '%s\n' "$added" | grep '^supabase/migrations/'); do
    if grep -qiE 'create table' "$f" && grep -qiE '(person|profile|user|member|submitter)_id|email' "$f"; then
      note "$f: new table with person columns: the erase rule must match NOT NULL (nullable = erase the value, NOT NULL = erase the row); add it to person-references"
    fi
  done
  dbfiles+=(src/person-references.db.test.ts src/demo-final-guards.db.test.ts src/demo-read-only.db.test.ts)
  grep -qli showcase $(list '^supabase/migrations/') && dbfiles+=(src/showcase-expiry.db.test.ts src/showcase-tables.db.test.ts)
  skip "scripts/upgrade-test.sh" "heavy; run: bash scripts/upgrade-test.sh"
fi

# Web: pages, routes, actions, components, middleware
if has '^apps/web/src/(app|components|middleware)'; then
  wt="src/app/demo-changes-walk.test.ts src/app/demo-read-only-table.test.ts"
  has '^apps/web/src/middleware' && wt="$wt src/middleware.test.ts"
  # shellcheck disable=SC2086
  run "web quick tests (demo changes walk, read-only table, middleware)" pnpm --dir apps/web exec vitest run --maxWorkers=2 $wt
  note "guide screens, help index and route tiers are part of pnpm precheck; give a new page its Route Tier"
  note "screens: look at 390 and 320 wide, light and dark, in a browser (manual, docs/guides/phone-screens.md)"
fi

# Offered / peer standing visibility guards
offered_files=$(list '^(packages/core/src|ee/peer-standing/src)/.*\.tsx?$')
if [ -n "$offered_files" ] && grep -lEi 'offered|peer-standing|peerStanding' $offered_files 2>/dev/null | grep -q .; then
  g=$(cd packages/core && exists src/offered-dashboards.guard.test.ts src/offered-saved-analysis.guard.test.ts src/offered-peer-standing.guard.test.ts src/offered-notes.guard.test.ts src/offered-overlay.guard.test.ts src/derived-offered.guard.test.ts src/peer-standing-gate.guard.test.ts)
  # shellcheck disable=SC2086
  run "offered guards" pnpm --dir packages/core exec vitest run --maxWorkers=2 $g
else skip "offered guards" "no offered or peer-standing file changed"; fi

# Showcase
if has '^packages/showcase/'; then run "showcase package tests" pnpm --dir packages/showcase test -- --maxWorkers=2; else skip "showcase package tests" "no change"; fi
if has '^(packages/showcase|packages/core/src/showcase)'; then
  run "showcase-only-ways-out guard" pnpm --dir packages/core exec vitest run src/showcase-only-ways-out.test.ts
fi

# Reminders that no script can check offline
has '^\.changeset/' || note "no .changeset file: add one, or the label no-release-note (and no-docs-needed) on the pull request"
note "if a screen changed and its guide chapter did not, a commit message needs a line 'No guide change: <why>'"

# DB tests, once, at the end. Changed *.db.test.ts files under core and ee run too.
for f in $(list '^packages/core/src/.*\.db\.test\.ts$'); do dbfiles+=("${f#packages/core/}"); done
for f in $(list '^ee/.*\.db\.test\.ts$'); do dbfiles+=("../../$f"); done
if [ ${#dbfiles[@]} -gt 0 ]; then
  uniq_db=$(printf '%s\n' "${dbfiles[@]}" | sort -u | tr '\n' ' ')
  dbrun=~/.claude/ziffr-dbtest/${ZIFFR_DBTEST:-dbtest.sh}
  cmd="bash $dbrun $PWD $uniq_db"
  if [ $db = 0 ]; then skip "database tests" "--no-db; would run: $cmd"
  elif [ ! -x "$dbrun" ]; then skip "database tests" "$dbrun not installed; run: pnpm --filter @ziffr/core exec vitest run --config vitest.db.config.ts $uniq_db"
  elif [ $force = 0 ] && [ -x ~/.claude/ziffr-dbtest/headroom.sh ] && ! room=$(bash ~/.claude/ziffr-dbtest/headroom.sh); then skip "database tests" "no room: skip DB ($room); run later: $cmd"
  else
    # shellcheck disable=SC2086
    run "database tests" bash "$dbrun" "$PWD" $uniq_db
  fi
else skip "database tests" "nothing that needs the database changed"; fi

rm -f "$log"
[ $fails -eq 0 ] && echo "verify-pr: no FAIL." || echo "verify-pr: $fails FAIL."
exit $((fails > 0))
