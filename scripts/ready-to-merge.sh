#!/bin/sh
# Ready to merge (CONTRIBUTING.md, CI): adds the label `full-checks` to a pull request exactly once, as the last
# event, so the heavy checks run once on the head that will merge. If the branch is behind main it is updated
# first and the label waits until the new head is visible, so the label never cancels a run it just started.
# Usage: scripts/ready-to-merge.sh [--auto] <pr-number>   (--auto also enables squash auto-merge). Needs only gh.
set -eu

auto=0
pr=""
for arg in "$@"; do
  case "$arg" in
    --auto) auto=1 ;;
    -*) echo "unknown option: $arg" >&2; exit 2 ;;
    *) pr="$arg" ;;
  esac
done
case "$pr" in
  ''|*[!0-9]*) echo "usage: scripts/ready-to-merge.sh [--auto] <pr-number>" >&2; exit 2 ;;
esac

view() { gh pr view "$pr" --json "$1" --jq "$2"; }

[ "$(view state .state)" = OPEN ] || { echo "PR #$pr is not open" >&2; exit 1; }
[ "$(view isDraft .isDraft)" = false ] || { echo "PR #$pr is a draft: mark it ready first" >&2; exit 1; }
if [ -n "$(view labels '.labels[] | select(.name == "full-checks") | .name')" ]; then
  echo "PR #$pr already has full-checks: a second run would only repeat the first" >&2
  exit 1
fi

# Two branches can take the same migration number; each is green alone, and main cannot migrate after both merged.
# Checked against main as it is now (a merge that lands while the checks run can still slip through).
added="$(gh api "repos/{owner}/{repo}/pulls/$pr/files" --paginate \
  --jq '.[] | select(.status == "added" or .status == "renamed") | .filename | select(startswith("supabase/migrations/")) | ltrimstr("supabase/migrations/")')"
if [ -n "$added" ]; then
  on_main="$(gh api "repos/{owner}/{repo}/git/trees/main:supabase/migrations" --jq '.tree[].path')"
  for file in $added; do
    taken="$(printf '%s\n' "$on_main" | grep "^${file%%_*}_" | grep -vxF "$file" || true)"
    if [ -n "$taken" ]; then
      echo "PR #$pr: main already has a migration numbered ${file%%_*} ($taken): give $file a later number; nothing labelled" >&2
      exit 1
    fi
  done
fi

did="labelled"
if [ "$(view mergeStateStatus .mergeStateStatus)" = BEHIND ]; then
  old="$(view headRefOid .headRefOid)"
  gh pr update-branch "$pr" >/dev/null
  tries=0
  while [ "$(view headRefOid .headRefOid)" = "$old" ]; do
    tries=$((tries + 1))
    [ "$tries" -le 30 ] || { echo "the updated head did not appear after 60 s; nothing labelled" >&2; exit 1; }
    sleep 2
  done
  did="updated the branch, then labelled"
fi

gh pr edit "$pr" --add-label full-checks >/dev/null
if [ "$auto" = 1 ]; then
  gh pr merge "$pr" --auto --squash >/dev/null
  did="$did and enabled squash auto-merge"
fi
echo "PR #$pr: $did on head $(view headRefOid '.headRefOid[0:9]')."
