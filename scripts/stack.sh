#!/usr/bin/env bash
# Brings up the one local Supabase stack and puts it in step with THIS checkout's migrations (`pnpm stack`).
#
# Every worktree names the same stack (project_id in supabase/config.toml), so a second worktree does not start a second
# stack; it uses the one that runs. What differs between worktrees is the migrations each branch holds. This script
# compares them, so the stack follows the worktree you start it from:
#   - stack not running                         -> supabase start
#   - this checkout has migrations it lacks     -> supabase migration up (adds only, nothing is lost)
#   - it has migrations this checkout lacks     -> stops and says so (another branch ran ahead); `--reset` rebuilds it from
#                                                  this checkout and re-seeds the demo data, `--check` only reports.
# Never resets without --reset. Nothing here locks the stack: do not run it while another session's database test runs on it.
set -euo pipefail

mode="${1:-}"
case "$mode" in "" | --reset | --check) ;; *) echo "usage: pnpm stack [--check | --reset]"; exit 2 ;; esac

cd "$(git rev-parse --show-toplevel)"
# For tests of this script and for a stack kept elsewhere (a folder with supabase/config.toml).
workdir_args=()
config=supabase/config.toml
if [ -n "${ZIFFR_STACK_WORKDIR:-}" ]; then workdir_args=(--workdir "$ZIFFR_STACK_WORKDIR"); config="$ZIFFR_STACK_WORKDIR/supabase/config.toml"; fi

project=$(sed -n 's/^project_id *= *"\([^"]*\)".*/\1/p' "$config" | head -n 1)
[ -n "$project" ] || { echo "No project_id in $config"; exit 2; }
db="supabase_db_$project"

docker info > /dev/null 2>&1 || { echo "Docker is not running (start OrbStack or Docker)."; exit 2; }

running() { [ "$(docker inspect -f '{{.State.Running}}' "$db" 2> /dev/null)" = "true" ]; }

if ! running; then
  [ "$mode" = "--check" ] && { echo "stack $project: not running"; exit 1; }
  echo "stack $project: starting"
  supabase start ${workdir_args[@]+"${workdir_args[@]}"}
fi

# Versions in the database against the files of this checkout (a migration file is <version>_<name>.sql).
applied=$(docker exec "$db" psql -U postgres -tAc "select version from supabase_migrations.schema_migrations order by 1" 2> /dev/null || true)
here=$(for f in supabase/migrations/*.sql; do b=${f##*/}; echo "${b%%_*}"; done | sort)
applied=$(printf '%s\n' "$applied" | sed '/^$/d' | sort)

ahead=$(comm -13 <(printf '%s\n' "$here") <(printf '%s\n' "$applied") | sed '/^$/d')   # in the stack, not in this checkout
behind=$(comm -23 <(printf '%s\n' "$here") <(printf '%s\n' "$applied") | sed '/^$/d')  # in this checkout, not in the stack

if [ "$mode" = "--reset" ]; then
  echo "stack $project: resetting from this checkout (demo data is re-seeded)"
  supabase db reset ${workdir_args[@]+"${workdir_args[@]}"}
elif [ -n "$ahead" ]; then
  echo "stack $project: holds $(printf '%s\n' "$ahead" | wc -l | tr -d ' ') migration(s) this checkout does not have (another branch ran ahead), first: $(printf '%s\n' "$ahead" | head -n 1)"
  echo "Run \`pnpm stack --reset\` to rebuild it from this checkout, or use a stack of its own."
  exit 3
elif [ -n "$behind" ]; then
  if [ "$mode" = "--check" ]; then echo "stack $project: $(printf '%s\n' "$behind" | wc -l | tr -d ' ') migration(s) of this checkout still to apply"; exit 1; fi
  echo "stack $project: applying $(printf '%s\n' "$behind" | wc -l | tr -d ' ') migration(s) of this checkout"
  supabase migration up ${workdir_args[@]+"${workdir_args[@]}"} > /dev/null
else
  echo "stack $project: in step with this checkout"
fi
