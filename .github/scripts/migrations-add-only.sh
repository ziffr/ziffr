#!/usr/bin/env bash
# Migrations are add-only (AGENTS.md rule 5): a pull request may add files to supabase/migrations, never change,
# delete or rename one that is already merged. Installations have applied those, so a change would never reach them.
# The agents' guard hook gives the same feedback early; this check is the one that holds.
#
# One narrow exception: a version is the key of a migration in the database, so two files with the same version cannot
# both be applied (the second fails, on every fresh database and in the migrate step of a follower). Adding a file cannot
# repair that. A rename is therefore allowed when it changes nothing but the version in the name (the content is identical,
# R100), the old version is shared with another file on the base branch, and the new version is free there.
set -euo pipefail
base="origin/${GITHUB_BASE_REF:-main}"
changed=$(git diff --name-status --diff-filter=MDRT "$base"...HEAD -- supabase/migrations)
if [ -z "$changed" ]; then
  echo "Migrations: only new files."
  exit 0
fi

on_base=$(git ls-tree --name-only "$base" supabase/migrations/ | sed 's|.*/||')
bad=""
while IFS=$'\t' read -r status old new; do
  if [ "$status" = "R100" ]; then
    old_name=${old##*/}; new_name=${new##*/}
    old_version=${old_name%%_*}; new_version=${new_name%%_*}
    sharing=$(printf '%s\n' "$on_base" | grep -c "^${old_version}_" || true)
    taken=$(printf '%s\n' "$on_base" | grep -c "^${new_version}_" || true)
    if [ "${old_name#*_}" = "${new_name#*_}" ] && [ "$old_version" != "$new_version" ] && [ "$sharing" -ge 2 ] && [ "$taken" -eq 0 ]; then
      echo "Migration renamed to give a shared version its own: $old_name -> $new_name"
      continue
    fi
  fi
  bad="${bad}${status}	${old}	${new}
"
done <<< "$changed"

if [ -n "$bad" ]; then
  echo "Merged migrations were changed, deleted or renamed:"
  printf '%s' "$bad"
  echo "Write a new migration file instead."
  exit 1
fi
echo "Migrations: only new files, and renames that gave a shared version its own."
