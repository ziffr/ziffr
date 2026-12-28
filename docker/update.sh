#!/bin/sh
# Ziffr's updater for an Installation run with Docker Compose (spec 0015, docker/README.md "Upgrading"). Run it in the
# folder of compose.yml:
#
#   sh update.sh --check     # the running and the newest version, and nothing else
#   sh update.sh             # to the newest release
#   sh update.sh 1.2.3       # to that release
#
# `docker compose pull` alone does not update Ziffr: compose.yml names the version and changes between releases. This
# script backs up the database and the keys (and Automation's data while it is on) into backups/, downloads the
# release's compose.yml, checks it, keeps the old one as compose.yml.previous, and starts the new version. If that does
# not start, the old compose.yml is put back. The database is not rolled back: migrations only add. It never writes your
# settings file or compose.override.yml, and never goes to an older version.
#
# What it runs from the internet: the release's own update.sh replaces this one first, so that a release can bring a
# step this copy does not know.
set -eu

# The release writes its version here in the copy it attaches (scripts/release-files.mjs); on main it is a placeholder.
ZIFFR_VERSION=0.0.0-dev
RELEASES="${ZIFFR_RELEASE_URL:-https://github.com/ziffr/ziffr/releases}"

say() { printf '%s\n' "$*"; }
fail() { printf 'Ziffr update: %s\n' "$*" >&2; exit 1; }

# The release version a compose file starts, empty when it names none (main's copy).
file_version() { sed -n 's|^ *image: *\${ZIFFR_IMAGE:-ghcr\.io/ziffr/ziffr:\([0-9]*\.[0-9]*\.[0-9]*\)}.*|\1|p' "$1" | head -n 1; }
n8n_version() { sed -n 's|^ *image: *docker\.n8n\.io/n8nio/n8n:\([0-9.]*\) *$|\1|p' "$1" | head -n 1; }
# True when version $1 is newer than version $2.
newer() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)" = "$1" ]; }
# The release version the app's container was made from, empty when there is none.
running_version() {
  id=$(docker compose ps -a -q app 2> /dev/null | head -n 1)
  [ -n "$id" ] || return 0
  docker inspect -f '{{.Config.Image}}' "$id" 2> /dev/null | sed -n 's|^ghcr\.io/ziffr/ziffr:\([0-9]*\.[0-9]*\.[0-9]*\)$|\1|p'
}

fetch() { curl -fsSL "$1" -o "$2" 2> /dev/null; }

tmp=""
locked=""
swapped=""
automation_stopped=""
backup=""

finish() {
  status=$?
  trap - EXIT
  set +e
  if [ -n "$automation_stopped" ]; then docker compose start automation > /dev/null 2>&1; fi
  # Only reached with `swapped` set when the script was stopped half way: a failed start rolls back by itself.
  if [ -n "$swapped" ]; then
    cp compose.yml.previous compose.yml
    say "Interrupted. The compose.yml of before is back in place; run sh update.sh again to finish. Backup: $backup" >&2
  fi
  [ -z "$tmp" ] || rm -rf "$tmp"
  [ -z "$locked" ] || rm -rf .update.lock
  exit "$status"
}

# Takes the release's own update.sh over this one and starts again with it, once. An older release has none.
self_update() { # version
  [ -z "${ZIFFR_UPDATE_SELF:-}" ] || return 0
  fetch "$RELEASES/download/v$1/update.sh" "$tmp/update.sh" || return 0
  # A cut off or unexpected download is not taken.
  if [ "$(head -n 1 "$tmp/update.sh")" != "#!/bin/sh" ] || [ "$(tail -n 1 "$tmp/update.sh")" != "# end of update.sh" ] ||
    ! grep -qx "ZIFFR_VERSION=$1" "$tmp/update.sh" || ! sh -n "$tmp/update.sh" 2> /dev/null; then
    say "The update.sh of $1 could not be checked; continuing with this one."
    return 0
  fi
  if [ -f update.sh ] && cmp -s "$tmp/update.sh" update.sh; then return 0; fi
  chmod 644 "$tmp/update.sh"
  mv "$tmp/update.sh" update.sh
  say "Took the update.sh of $1."
  rm -rf "$tmp" .update.lock
  trap - EXIT
  ZIFFR_UPDATE_SELF=1 exec sh ./update.sh "$1"
}

# The same commands as docker/README.md "Backups", into a folder only you can read. Any failure ends the update.
back_up() {
  db=$(docker compose ps -q db 2> /dev/null | head -n 1)
  [ -n "$db" ] || fail "The database is not running, so it cannot be backed up. Start Ziffr first: docker compose up -d --wait"
  auto=""
  if docker compose config --services 2> /dev/null | grep -qx automation; then
    auto=$(docker compose ps -a -q automation | head -n 1)
    [ -n "$auto" ] || fail "Automation is on but has no container, so it cannot be backed up. Start Ziffr first: docker compose up -d --wait"
  fi
  stamp=$(date +%F-%H%M%S)
  backup="backups/$stamp"
  mkdir -p backups
  chmod 700 backups
  [ ! -e "$backup" ] || backup="$backup-$$"
  mkdir "$backup"
  day=$(date +%F)

  say "Backing up the database ..."
  docker compose exec -T db pg_dump -U postgres -d postgres --format custom > "$backup/ziffr-$day.dump" ||
    fail "The database backup failed. Nothing was changed."
  [ -s "$backup/ziffr-$day.dump" ] && docker compose exec -T db pg_restore -l < "$backup/ziffr-$day.dump" > /dev/null ||
    fail "The database backup is not readable. Nothing was changed."

  say "Backing up the keys ..."
  # Written by this shell, not by the container, so the file is yours and readable by you alone.
  docker run --rm --volumes-from "$db:ro" alpine tar czf - -C /keys . > "$backup/ziffr-keys-$day.tgz" &&
    tar tzf "$backup/ziffr-keys-$day.tgz" > /dev/null || fail "The backup of the keys failed. Nothing was changed."

  if [ -n "$auto" ]; then
    say "Backing up Automation (it stops for a moment) ..."
    automation_stopped=1
    docker compose stop automation || fail "Automation could not be stopped for its backup. Nothing was changed."
    docker run --rm --volumes-from "$auto:ro" alpine tar czf - -C /home/node/.n8n . > "$backup/ziffr-automation-$day.tgz" &&
      tar tzf "$backup/ziffr-automation-$day.tgz" > /dev/null || fail "The backup of Automation failed. Nothing was changed."
    docker compose start automation || fail "Automation did not start again after its backup. Run docker compose up -d."
    automation_stopped=""
  fi
  cp compose.yml "$backup/compose.yml"
  say "Backup: $(pwd)/$backup"
}

# `migrate` of an older release stops on a database that a newer one has migrated, and the app waits for it. Migrations
# only add, so that release's app runs with the database: it is started with the step left out. True when done.
skip_migrate() {
  docker compose logs migrate 2> /dev/null | grep -q "Remote migration versions not found" || return 1
  sed 's|^\(    command: \)\[node, docker/migrate\.mjs\]$|\1["true"] # update.sh: the database is newer; the next update brings the step back|' \
    compose.yml.previous > "$tmp/rollback.yml"
  ! cmp -s "$tmp/rollback.yml" compose.yml.previous || return 1
  cp "$tmp/rollback.yml" compose.yml
  start >&2
}

start() { docker compose up -d --wait --wait-timeout "${ZIFFR_UPDATE_WAIT:-900}"; }

roll_back() { # from to
  docker compose logs --tail 40 init migrate app >&2 || true
  say "" >&2
  say "Ziffr $2 did not start. Putting $1 back ..." >&2
  moved=""
  [ "$(n8n_version compose.yml.previous)" = "$(n8n_version compose.yml)" ] || moved=1
  cp compose.yml.previous compose.yml
  swapped=""
  if start >&2; then
    say "The update to $2 failed. Ziffr $1 runs again, with the compose.yml of before." >&2
  elif skip_migrate; then
    say "The update to $2 failed. Ziffr $1 runs again." >&2
    say "$2 had already changed the database, so compose.yml of $1 now leaves out its migrate step. Keep it that way until an update succeeds." >&2
  else
    say "The update to $2 failed, and $1 did not start again either. See docker compose logs, then run docker compose up -d." >&2
  fi
  say "The database was not rolled back: migrations only add, so $1 works with it." >&2
  if [ -n "$moved" ] && docker compose config --services 2> /dev/null | grep -qx automation; then
    say "Automation was moved to a newer n8n, and n8n cannot go back. If it does not work, restore its data from the backup (docker/README.md, \"Backups\")." >&2
  fi
  say "Backup from before the update: $(pwd)/$backup" >&2
  exit 1
}

main() {
  check=""
  wanted=""
  for arg in "$@"; do
    case "$arg" in
      --check) check=1 ;;
      -*) fail "Unknown option $arg. Use: sh update.sh [--check] [version]" ;;
      *)
        [ -z "$wanted" ] || fail "Give one version only."
        wanted="${arg#v}"
        printf '%s\n' "$wanted" | grep -Eqx '[0-9]+\.[0-9]+\.[0-9]+' || fail "A version looks like 1.2.3, not $arg."
        ;;
    esac
  done

  command -v docker > /dev/null 2>&1 || fail "Docker is needed."
  docker compose version > /dev/null 2>&1 || fail "Docker Compose 2.24 or newer is needed (docker compose version)."
  command -v curl > /dev/null 2>&1 || fail "curl is needed."
  [ -f compose.yml ] || fail "Run this in the folder of compose.yml (the one you installed Ziffr in)."
  in_file=$(file_version compose.yml)
  [ -n "$in_file" ] || fail "compose.yml names no Ziffr release, so there is nothing to compare with. See docker/README.md, \"Upgrading\"."

  umask 077
  trap finish EXIT
  trap 'exit 130' INT TERM HUP
  if [ -z "$check" ]; then
    mkdir .update.lock 2> /dev/null ||
      fail "Another update is running in this folder. If none is (it was cut off), remove the folder .update.lock and run this again."
    locked=1
  fi
  tmp=$(mktemp -d ./.update.XXXXXX)

  running=$(running_version)
  installed="$in_file"
  if [ -n "$running" ] && newer "$running" "$installed"; then installed="$running"; fi
  latest=""
  if fetch "$RELEASES/latest/download/compose.yml" "$tmp/latest.yml"; then latest=$(file_version "$tmp/latest.yml"); fi
  if [ -n "$running" ]; then say "Running version: $running"; else say "Running version: none ($in_file in compose.yml)"; fi
  say "Newest version:  ${latest:-unknown (GitHub could not be reached)}"
  target="${wanted:-$latest}"
  [ -z "$check" ] || exit 0
  [ -n "$target" ] || fail "Could not find the newest release. Check your connection, or name a version."
  if newer "$installed" "$target"; then fail "$target is older than $installed. Ziffr is not moved to an older version."; fi
  if [ "$target" = "$in_file" ] && [ "$target" = "$running" ]; then
    say "Ziffr $target is running already. Nothing to do."
    exit 0
  fi
  # ZIFFR_IMAGE or an override that names another image would keep that image whatever compose.yml says.
  docker compose config --images 2> /dev/null | grep -qx "ghcr.io/ziffr/ziffr:$in_file" ||
    fail "Your settings name another Ziffr image than compose.yml does (ZIFFR_IMAGE, or compose.override.yml). Change that first; update.sh handles the release images only."

  self_update "$target"

  fetch "$RELEASES/download/v$target/compose.yml" "$tmp/compose.yml" ||
    fail "Could not download the compose.yml of $target. Is there such a release? Nothing was changed."
  [ "$(file_version "$tmp/compose.yml")" = "$target" ] || fail "The downloaded compose.yml does not start $target. Nothing was changed."
  # As Compose would read it here, with your override.
  set -- --project-directory . -f "$tmp/compose.yml"
  for override in compose.override.yml compose.override.yaml; do
    [ ! -f "$override" ] || set -- "$@" -f "$override"
  done
  docker compose "$@" config -q || fail "Docker Compose does not accept the compose.yml of $target here. Nothing was changed."

  back_up
  say "Downloading Ziffr $target ..."
  docker compose "$@" pull || fail "The download of the images failed. Nothing was changed. Backup: $(pwd)/$backup"

  cp compose.yml compose.yml.previous
  swapped=1
  # The same permissions as the file it replaces.
  cp "$tmp/compose.yml" compose.yml

  say "Starting Ziffr $target ..."
  start || roll_back "$installed" "$target"
  [ "$(running_version)" = "$target" ] || roll_back "$installed" "$target"
  swapped=""

  say ""
  say "Ziffr $target is running. The compose.yml of before is compose.yml.previous."
  say "Backup: $(pwd)/$backup. It holds the keys beside the data: keep the two apart, and copy them off this machine."
  say "What changed: https://github.com/ziffr/ziffr/releases"
}

main "$@"
exit
# end of update.sh
