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
# release's compose.yml, checks it, keeps the old one as compose.yml.previous, and starts the new version. If Ziffr itself
# does not start, the old compose.yml is put back; a sick optional service alone does not undo an update. The database is not rolled back: migrations only add. It never writes your
# settings file or compose.override.yml, and never goes to an older version.
#
# What it runs from the internet: the release's own update.sh replaces this one first, so that a release can bring a
# step this copy does not know.
set -eu

# The release writes its version here in the copy it attaches (scripts/release-files.mjs); on main it is a placeholder.
ZIFFR_VERSION=0.0.0-dev
# The public key of Ziffr's releases, written here by the same step; empty while releases are not signed.
ZIFFR_RELEASE_KEY=""
RELEASES="${ZIFFR_RELEASE_URL:-https://github.com/ziffr/ziffr/releases}"

say() { printf '%s\n' "$*"; }
fail() { printf 'Ziffr update: %s\n' "$*" >&2; exit 1; }

# The release version a compose file starts, empty when it names none (main's copy).
file_version() { sed -n 's|^ *image: *\${ZIFFR_IMAGE:-ghcr\.io/ziffr/ziffr:\([0-9]*\.[0-9]*\.[0-9]*\)[@}].*|\1|p' "$1" | head -n 1; }
# The image a compose file starts for that release, with its digest when the file pins one.
file_image() { sed -n 's|^ *image: *\${ZIFFR_IMAGE:-\(ghcr\.io/ziffr/ziffr:[^}]*\)}.*|\1|p' "$1" | head -n 1; }
n8n_version() { sed -n 's|^ *image: *docker\.n8n\.io/n8nio/n8n:\([0-9.]*\)\(@sha256:[0-9a-f]*\)\{0,1\} *$|\1|p' "$1" | head -n 1; }
# True when version $1 is newer than version $2.
newer() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)" = "$1" ]; }
# The release version the app's container was made from, empty when there is none.
running_version() {
  id=$(docker compose ps -a -q app 2> /dev/null | head -n 1)
  [ -n "$id" ] || return 0
  docker inspect -f '{{.Config.Image}}' "$id" 2> /dev/null | sed -n 's|^ghcr\.io/ziffr/ziffr:\([0-9]*\.[0-9]*\.[0-9]*\)\(@sha256:[0-9a-f]*\)\{0,1\}$|\1|p'
}

# An https source stays https, redirects included.
fetch() {
  case "$1" in
    https://*) curl --proto '=https' --proto-redir '=https' -fsSL "$1" -o "$2" 2> /dev/null ;;
    *) curl -fsSL "$1" -o "$2" 2> /dev/null ;;
  esac
}
# Replaces compose.yml in one step, keeping its permissions: it is never half written.
put() { cp -p compose.yml compose.yml.update-new && cat "$1" > compose.yml.update-new && mv -f compose.yml.update-new compose.yml; }

tmp=""
locked=""
# Where the update is, for an interruption: trial (compose.yml holds the new file, nothing started), starting, rolling.
stage=""
# The marker of an update in progress holds its target version. marked: this run made it. marker_was: what it held before.
marked=""
marker_was=""
automation_stopped=""
partial=""
backup=""
from=""
to=""

finish() {
  status=$?
  trap - EXIT
  # A second Ctrl-C or a lost terminal must not cut this short.
  trap '' INT TERM HUP PIPE
  set +e
  if [ -n "$automation_stopped" ]; then docker compose start automation > /dev/null 2>&1; fi
  if [ "$stage" = trial ] && put "$tmp/old.yml"; then
    [ -z "$marked" ] || rm -f .update-in-progress
    [ -z "$marker_was" ] || printf '%s\n' "$marker_was" > .update-in-progress
  fi
  [ -z "$partial" ] || rm -rf "$partial"
  [ -z "$tmp" ] || rm -rf "$tmp" compose.yml.update-new
  [ -z "$locked" ] || rm -rf .update.lock
  # Only when stopped half way: a failed start is dealt with below. compose.yml is whole and checked either way, so
  # nothing has to be undone here; say how to finish.
  case "$stage" in
    starting)
      say "Interrupted while starting $to. compose.yml is that of $to: docker compose up -d --wait finishes the update, or run sh update.sh again." >&2
      say "To go back instead: cp compose.yml.previous compose.yml && docker compose up -d --wait. Backup: $backup" >&2
      ;;
    rolling)
      say "Interrupted while going back to $from. compose.yml is that of $from: run docker compose up -d --wait." >&2
      say "If its migrate step refuses the database, run sh update.sh to go to $to again. Backup: $backup" >&2
      ;;
  esac
  exit "$status"
}

# One line for each service's container: service|state|health|exit code.
services() { docker compose ps -a --format '{{.Service}}|{{.State}}|{{.Health}}|{{.ExitCode}}' 2> /dev/null; }
# Services that are not well. A step that ran once and ended with 0 is well.
sick() {
  services | awk -F'|' '!($2 == "running" && $3 != "unhealthy") && !($2 == "exited" && $4 == 0) { print $1 }' |
    sort -u | tr '\n' ' ' | sed 's/ $//'
}
app_healthy() { services | grep -q '^app|running|healthy|'; }
# Ziffr itself: the app, what it stands on and the way to it, running the given version. Other services are optional.
runs_ziffr() { # version
  app_healthy && [ "$(running_version)" = "$1" ] || return 1
  services | awk -F'|' '$1 ~ /^(db|auth|rest|proxy)$/ && !($2 == "running" && ($3 == "" || $3 == "healthy")) { bad = 1 } END { exit bad }'
}
app_settles() {
  waited=0
  while services | grep -q '^app|running|starting|' && [ "$waited" -lt 300 ]; do sleep 5; waited=$((waited + 5)); done
}
# After a start that failed: true when Ziffr itself runs the version all the same. A long migration is waited for, however
# long: going back while it changes the database would be worse than waiting.
settle() { # version
  while services | grep -Eq '^migrate\|(running|restarting)\|'; do
    say "The database is still being migrated; waiting ..."
    sleep 10
  done
  services | grep -Eq '^migrate\|exited\|[^|]*\|0$' || return 1
  app_settles
  runs_ziffr "$1" && return 0
  # The app may not have been started yet when the wait ran out.
  start >&2 && return 0
  app_settles
  runs_ziffr "$1"
}

# --- Signed releases ----------------------------------------------------------------------------------------------------
# With ZIFFR_RELEASE_KEY set, what is downloaded must be what the release's signed release.json names. The same functions are
# in install.sh, dev-stack.sh and update.sh.
checking() { [ -n "$ZIFFR_RELEASE_KEY" ] && [ -z "${ZIFFR_SKIP_VERIFY:-}" ]; }
# Puts the release.json of release $3, from the address $1, into folder $2 once its signature is good. Says why not.
signed_release() {
  [ -n "$ZIFFR_RELEASE_KEY" ] || return 0
  if ! checking; then echo "WARNING: ZIFFR_SKIP_VERIFY is set, so the downloads of Ziffr $3 are not checked." >&2; return 0; fi
  command -v ssh-keygen > /dev/null 2>&1 ||
    { echo "ssh-keygen (OpenSSH 8.2 or newer) is needed to check the downloads. Install it, or set ZIFFR_SKIP_VERIFY=1 to go without the check." >&2; return 1; }
  printf 'ziffr-release %s\n' "$ZIFFR_RELEASE_KEY" > "$2/release-signers"
  { curl -fsSL "$1/release.json" -o "$2/release.json" && curl -fsSL "$1/release.json.sig" -o "$2/release.json.sig"; } ||
    { echo "Could not download the signed release.json of Ziffr $3." >&2; return 1; }
  ssh-keygen -Y verify -f "$2/release-signers" -I ziffr-release -n ziffr-release -s "$2/release.json.sig" < "$2/release.json" > /dev/null 2>&1 ||
    { echo "The signature of Ziffr $3 is not Ziffr's (or ssh-keygen is older than OpenSSH 8.2), so nothing of it is used." >&2; return 1; }
  grep -qx "  \"version\": \"$3\"," "$2/release.json" ||
    { echo "The signed release.json is not that of Ziffr $3, so nothing of it is used." >&2; return 1; }
}
# True when file $3 is the file $2 of the release whose release.json is in folder $1.
checked() {
  checking || return 0
  want=$(sed -n "s/^    \"$2\": \"\([0-9a-f]\{64\}\)\",\{0,1\}\$/\1/p" "$1/release.json")
  got=$(if command -v sha256sum > /dev/null 2>&1; then sha256sum < "$3"; else shasum -a 256 < "$3"; fi)
  [ -n "$want" ] && [ "${got%% *}" = "$want" ] ||
    { echo "$2 is not the file Ziffr's signed release names, so it is not used." >&2; return 1; }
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
  checked "$tmp" update.sh "$tmp/update.sh" || fail "Nothing was changed."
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
  [ -n "$db" ] || fail "The database is not running, so it cannot be backed up. Start it first: docker compose up -d --wait db"
  auto=""
  if docker compose config --services 2> /dev/null | grep -qx automation; then
    auto=$(docker compose ps -a -q automation | head -n 1)
    [ -n "$auto" ] || fail "Automation is on but has no container, so it cannot be backed up. Make it first: docker compose up --no-start automation"
  fi
  mkdir -p backups
  chmod 700 backups
  size=$(docker compose exec -T db psql -U postgres -d postgres -Atc "select pg_database_size(current_database())" | tr -d '\r')
  free=$(df -Pk backups | awk 'NR == 2 { print $4 }')
  printf '%s %s\n' "$size" "$free" | grep -Eqx '[0-9]+ [0-9]+' || fail "Could not tell how much room the backup needs. Nothing was changed."
  [ "$free" -gt $((size / 1024)) ] ||
    fail "Not enough free space for the backup: the database holds $((size / 1048576)) MB and $((free / 1024)) MB are free here. Nothing was changed."
  stamp=$(date +%F-%H%M%S)
  [ ! -e "backups/$stamp" ] || stamp="$stamp-$$"
  day=$(date +%F)
  # Under a name of its own until every check has passed; a failed one is removed.
  partial="backups/$stamp.partial"
  mkdir "$partial"

  say "Backing up the database ..."
  docker compose exec -T db pg_dump -U postgres -d postgres --format custom > "$partial/ziffr-$day.dump" ||
    fail "The database backup failed. Nothing was changed."
  # The whole dump is read back, not only its list of contents.
  [ -s "$partial/ziffr-$day.dump" ] && docker compose exec -T db pg_restore -f /dev/null < "$partial/ziffr-$day.dump" ||
    fail "The database backup is not readable. Nothing was changed."

  say "Backing up the keys ..."
  # With the database's own container, so no other program sees the keys. Written by this shell, so the file is yours.
  docker compose exec -T db tar czf - -C /keys . > "$partial/ziffr-keys-$day.tgz" &&
    tar tzf "$partial/ziffr-keys-$day.tgz" > /dev/null || fail "The backup of the keys failed. Nothing was changed."

  if [ -n "$auto" ]; then
    say "Backing up Automation (it stops for a moment) ..."
    automation_stopped=1
    docker compose stop automation || fail "Automation could not be stopped for its backup. Nothing was changed."
    docker cp "$auto:/home/node/.n8n/." - > "$partial/automation.tar" &&
      gzip -c "$partial/automation.tar" > "$partial/ziffr-automation-$day.tgz" && rm "$partial/automation.tar" &&
      tar tzf "$partial/ziffr-automation-$day.tgz" > /dev/null || fail "The backup of Automation failed. Nothing was changed."
    docker compose start automation || fail "Automation did not start again after its backup. Run docker compose up -d."
    automation_stopped=""
  fi
  cp compose.yml "$partial/compose.yml"
  mv "$partial" "backups/$stamp"
  partial=""
  backup="backups/$stamp"
  say "Backup: $(pwd)/$backup"
}

# The oldest release that works with the database (public.schema_floor), 0.0.0 for a database from before it. Fails
# when the database cannot be asked or answers anything unexpected.
minimum_version() {
  there=$(floor_sql "select to_regclass('public.schema_floor') is not null") || return 1
  case "$there" in
    f) echo 0.0.0 ;;
    t)
      floor=$(floor_sql "select min_app_version from public.schema_floor") || return 1
      printf '%s\n' "$floor" | grep -Eqx '[0-9]+\.[0-9]+\.[0-9]+' && printf '%s\n' "$floor"
      ;;
    *) return 1 ;;
  esac
}
floor_sql() { docker compose exec -T db psql -U postgres -d postgres -v ON_ERROR_STOP=1 -Atc "$1"; }

# `migrate` of an older release stops on a database that a newer one has migrated, and the app waits for it. Migrations
# only add, so that release's app runs with the database: it is started with the step left out. True when done.
skip_migrate() {
  docker compose logs migrate 2> /dev/null | grep -q "Remote migration versions not found" || return 1
  # The database's Minimum Version decides, as docker/migrate.mjs does; unread is not "none".
  if ! floor=$(minimum_version); then
    refused="The database's Minimum Version could not be read, so $from was not started without its migrate step."
    return 1
  fi
  if newer "$floor" "$from"; then
    refused="The database now needs Ziffr $floor or newer, so $from is not started on it."
    return 1
  fi
  sed 's|^\(    command: \)\[node, docker/migrate\.mjs\]$|\1["true"] # update.sh: the database is newer; the next update brings the step back|' \
    compose.yml.previous > "$tmp/rollback.yml"
  ! cmp -s "$tmp/rollback.yml" compose.yml.previous || return 1
  put "$tmp/rollback.yml"
  start >&2 || settle "$from"
}

start() { docker compose up -d --wait --wait-timeout "${ZIFFR_UPDATE_WAIT:-900}"; }

roll_back() {
  docker compose logs --tail 40 init migrate app >&2 || true
  say "" >&2
  if [ "$from" = "$to" ]; then
    stage=""
    fail "Ziffr $to did not start, and there is no earlier version to go back to. See docker compose logs. Backup: $(pwd)/$backup"
  fi
  say "Ziffr $to did not start. Putting $from back ..." >&2
  moved=""
  [ "$(n8n_version compose.yml.previous)" = "$(n8n_version compose.yml)" ] || moved=1
  stage=rolling
  put compose.yml.previous
  refused=""
  if start >&2 || settle "$from"; then
    rm -f .update-in-progress
    say "The update to $to failed. Ziffr $from runs again, with the compose.yml of before." >&2
  elif skip_migrate; then
    rm -f .update-in-progress
    say "The update to $to failed. Ziffr $from runs again." >&2
    say "$to had already changed the database, so compose.yml of $from now leaves out its migrate step. Keep it that way until an update succeeds." >&2
  elif [ -n "$refused" ]; then
    # compose.yml goes back to the new release's, so that a later `up` does not try the old app.
    put "$tmp/compose.yml"
    stage=""
    say "$refused" >&2
    say "The update to $to failed and Ziffr is not running. compose.yml is that of $to: see docker compose logs, then run sh update.sh again." >&2
    say "Backup from before the update: $(pwd)/$backup" >&2
    exit 1
  else
    say "The update to $to failed, and $from did not start again either. See docker compose logs, then run docker compose up -d." >&2
  fi
  stage=""
  say "The database was not rolled back: migrations only add, so $from works with it." >&2
  say "Never run supabase migration repair --status reverted on it: the next update would then run those migrations again and fail." >&2
  if [ -n "$moved" ] && docker compose config --services 2> /dev/null | grep -qx automation; then
    say "Automation was moved to a newer n8n, and n8n cannot go back. If it does not work, restore its data from the backup (docker/README.md, \"Backups\")." >&2
  fi
  say "Backup from before the update: $(pwd)/$backup" >&2
  exit 1
}

# Puts Ziffr's ready-made automations into Automation: switched off, with this Ziffr's address filled in. One that is
# there already is left as it is, so your changes stay; a later release only adds what is new (dev-stack.mjs, "flows").
load_flows() {
  jobs=$(docker compose exec -T app cat /app/docker/dev-stack.mjs < /dev/null) &&
    address=$(docker compose exec -T app sh -c '. /keys/app.env; printf %s "$ZIFFR_AUTOMATION_ZIFFR_URL"' < /dev/null) &&
    docker compose exec -T app tar -C /app/docker/flows -cf - . < /dev/null |
    docker compose exec -T automation sh -c 'rm -rf /tmp/ziffr-flows && mkdir /tmp/ziffr-flows && tar -xf - -C /tmp/ziffr-flows' &&
    docker compose exec -T automation sh -c '. /ziffr/automation.env && exec node -e "$@"' sh "$jobs" flows /tmp/ziffr-flows ziffr "" "$address" < /dev/null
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
  # A healthy app on compose.yml's version: no update is half done, whatever a leftover marker says.
  if [ -n "$running" ] && [ "$running" = "$in_file" ] && app_healthy; then rm -f .update-in-progress; fi
  [ -n "$target" ] || fail "Could not find the newest release. Check your connection, or name a version."
  if newer "$installed" "$target"; then fail "$target is older than $installed. Ziffr is not moved to an older version."; fi
  if [ "$target" = "$in_file" ] && [ "$target" = "$running" ] && app_healthy; then
    say "Ziffr $target is running already. Nothing to do."
    # Running this again is also how ready-made automations that could not be loaded, or were deleted, come back.
    if docker compose config --services 2> /dev/null | grep -qx automation; then
      say "$(load_flows 2> /dev/null || echo "The ready-made automations could not be loaded.")"
    fi
    exit 0
  fi
  # ZIFFR_IMAGE or an override that names another image would keep that image whatever compose.yml says.
  docker compose config --images 2> /dev/null | grep -qxF "$(file_image compose.yml)" ||
    fail "Your settings name another Ziffr image than compose.yml does (ZIFFR_IMAGE, or compose.override.yml). Change that first; update.sh handles the release images only."

  signed_release "$RELEASES/download/v$target" "$tmp" "$target" || fail "Nothing was changed."
  self_update "$target"

  fetch "$RELEASES/download/v$target/compose.yml" "$tmp/compose.yml" ||
    fail "Could not download the compose.yml of $target. Is there such a release? Nothing was changed."
  checked "$tmp" compose.yml "$tmp/compose.yml" || fail "Nothing was changed."
  [ "$(file_version "$tmp/compose.yml")" = "$target" ] || fail "The downloaded compose.yml does not start $target. Nothing was changed."
  cp -p compose.yml "$tmp/old.yml"
  # Checked in place of compose.yml, so that Compose reads it exactly as `up` will: your override and settings included.
  stage=trial
  put "$tmp/compose.yml"
  docker compose config -q || fail "Docker Compose does not accept the compose.yml of $target here. Nothing was changed."
  put "$tmp/old.yml"
  stage=""

  unwell=$(sick)
  [ -z "$unwell" ] ||
    say "Warning: not healthy before the update: $unwell. See docker compose logs. The update goes on; it is not undone for an optional service."

  back_up
  # compose.yml.previous is kept from before only while an update is in progress (cut off, or a rollback that failed) and
  # compose.yml is still the file that update put there. Otherwise the file to go back to is the one there now.
  if [ -f compose.yml.previous ] && [ -f .update-in-progress ] && [ "$(cat .update-in-progress)" = "$in_file" ]; then
    marker_was="$in_file"
  else
    cp -p "$tmp/old.yml" compose.yml.previous
    # A migrate step left out by an earlier fallback is put back: going back to this file then has to pass the Minimum
    # Version check again (skip_migrate).
    sed 's|^\(    command: \)\["true"\].*$|\1[node, docker/migrate.mjs]|' "$tmp/old.yml" > compose.yml.previous
    marked=1
  fi
  printf '%s\n' "$target" > .update-in-progress
  say "Downloading Ziffr $target ..."
  stage=trial
  put "$tmp/compose.yml"
  docker compose pull || fail "The download of the images failed. Nothing was changed. Backup: $(pwd)/$backup"

  from=$(file_version compose.yml.previous)
  to="$target"

  say "Starting Ziffr $target ..."
  stage=starting
  start || settle "$target" || roll_back
  [ "$(running_version)" = "$target" ] || roll_back
  stage=""
  rm -f .update-in-progress

  say ""
  say "Ziffr $target is running. The compose.yml of before is compose.yml.previous."
  unwell=$(sick)
  [ -z "$unwell" ] || say "Not healthy: $unwell. Ziffr was updated all the same; see docker compose logs $unwell"
  say "Backup: $(pwd)/$backup. It holds the keys beside the data: keep the two apart, and copy them off this machine."
  if docker compose config --services 2> /dev/null | grep -qx automation; then
    say "$(load_flows 2> /dev/null || echo "The ready-made automations could not be loaded. Ziffr was updated all the same.")"
  fi
  say "What changed: https://github.com/ziffr/ziffr/releases"
}

main "$@"
exit
# end of update.sh
