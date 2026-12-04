#!/usr/bin/env bash
# No two files in supabase/migrations may share a version (the digits before the first underscore, AGENTS.md rule 5).
# The version is the key of a migration in the database: two files with one version cannot both be applied, so every fresh
# database and every follower's migrate step fails. Two pull requests can each pick the same version and pass alone; this
# check runs on pull requests, in the merge queue and on main, where the combination is what counts.
# Run in the repository root; reads the files git tracks in the checked-out tree.
set -euo pipefail
dir=supabase/migrations
bad=""
seen=""
while IFS= read -r path; do
  [ -n "$path" ] || continue
  name=${path##*/}
  version=${name%%_*}
  if [[ "$name" != *_* ]] || ! [[ "$version" =~ ^[0-9]{14}$ ]]; then
    bad="${bad}  ${name}
"
    continue
  fi
  seen="${seen}${version} ${name}
"
done < <(git ls-files "$dir" | grep '\.sql$' || true)

status=0
if [ -n "$bad" ]; then
  echo "Migration files whose name does not start with 14 digits and an underscore:"
  printf '%s' "$bad"
  status=1
fi
for version in $(printf '%s' "$seen" | cut -d' ' -f1 | sort | uniq -d); do
  echo "Two migrations share the version $version:"
  printf '%s' "$seen" | grep "^$version " | cut -d' ' -f2 | sed 's/^/  /'
  status=1
done
if [ "$status" -ne 0 ]; then
  echo "Give the later one a free, later version. Never edit a merged migration: see AGENTS.md rule 5."
  exit 1
fi
echo "Migrations: every version is unique."
