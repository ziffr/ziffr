#!/bin/sh
# Restores a Ziffr backup (ticket #1762, docker/README.md "Backups"): stops the app, restores the database dump as the
# database's own superuser, checks that sign-in data and Metrics are back, and starts the app again. Run it in the
# folder of compose.yml, with the stack's database running:
#
#   sh restore.sh ziffr-2026-12-01.dump
#
# Why the role matters: the dump is restored as supabase_admin. The `postgres` role may not touch the auth schema, so a
# restore as it loses the sign-in data and most tables and prints thousands of errors, while looking as if it worked.
#
# A database that Ziffr has used is first saved to a dump of its own, then emptied (its volume is made anew) and the
# backup restored into the empty one. Restoring over it would leave the tables a newer release added, and the next update
# would fail on them.
#
# It never drops data silently: if the database already holds Metrics it stops and says so, unless you add --yes.
# The fresh-install test (docker/e2e-test.sh, step 6) runs this script, so the documented command is the tested one.
set -eu

say() { printf '%s\n' "$*"; }
fail() { printf 'Ziffr restore: %s\n' "$*" >&2; exit 1; }

FILE=""
YES=""
safety=""
for arg in "$@"; do
  case "$arg" in
    --yes) YES=1 ;;
    -*) fail "Unknown option $arg. Use: sh restore.sh <backup file> [--yes]" ;;
    *) [ -z "$FILE" ] || fail "Give one backup file only."; FILE="$arg" ;;
  esac
done
[ -n "$FILE" ] || fail "Say which backup to restore: sh restore.sh <backup file> [--yes]"
[ -f "$FILE" ] || fail "The file $FILE does not exist."
[ -s "$FILE" ] || fail "The file $FILE is empty."

docker compose version > /dev/null 2>&1 || fail "Docker Compose is needed (docker compose version)."
[ -f compose.yml ] || fail "Run this in the folder of compose.yml (the one you installed Ziffr in)."
[ -n "$(docker compose ps --status running -q db 2> /dev/null)" ] || fail "The database is not running. Start it with: docker compose up -d --wait db"

# One database call as the superuser. The password is read inside the container; it never appears here.
dbsh() { docker compose exec -T db sh -c '. /keys/db.env && PGPASSWORD="$POSTGRES_PASSWORD" exec "$@"' sh "$@"; }
count() { # table -> number of rows, 0 when the table does not exist
  there=$(dbsh psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc "select count(*) from information_schema.tables where table_schema || '.' || table_name = '$1'" 2> /dev/null || echo 0)
  if [ "$there" = "1" ]; then dbsh psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc "select count(*) from $1" 2> /dev/null || echo 0; else echo 0; fi
}

# Is the file a dump at all? (It is checked before anything is stopped or replaced.)
docker compose exec -T db pg_restore -f /dev/null < "$FILE" > /dev/null 2>&1 || fail "$FILE is not a Ziffr database dump (made with pg_dump --format custom)."

have=$(count public.metrics)
if [ "$have" != "0" ] && [ -z "$YES" ]; then
  fail "The database already holds $have Metrics, and a restore replaces them. Nothing was changed. If that is what you want, run it again with --yes."
fi

used=$(dbsh psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc "select to_regclass('supabase_migrations.schema_migrations') is not null" | tr -d '\r') ||
  fail "The database could not be asked what it holds. Nothing was changed."
if [ "$used" = "t" ]; then
  db=$(docker compose ps -q db | head -n 1)
  volume=$(docker inspect -f '{{range .Mounts}}{{if and (eq .Destination "/var/lib/postgresql/data") (eq .Type "volume")}}{{.Name}}{{end}}{{end}}' "$db")
  [ -n "$volume" ] || fail "The database's data is not in a Docker volume, so it cannot be emptied here. Empty its folder yourself, start it (docker compose up -d --wait db) and run this again. Nothing was changed."
  safety="ziffr-before-restore-$(date +%F-%H%M%S).dump"
  say "Saving the database as it is now to $safety ..."
  (umask 077 && docker compose exec -T db pg_dump -U postgres -d postgres --format custom > "$safety") &&
    docker compose exec -T db pg_restore -f /dev/null < "$safety" ||
    { rm -f "$safety"; fail "The database as it is could not be saved. Nothing was changed."; }
  say "Emptying the database ..."
  docker compose stop > /dev/null 2>&1 && docker compose rm -sf db > /dev/null 2>&1 && docker volume rm "$volume" > /dev/null ||
    fail "The database could not be emptied. Its data is in $safety. Start Ziffr again with docker compose up -d --wait."
  docker compose up -d --wait db > /dev/null || fail "The empty database did not start. Your data is in $safety and $FILE."
else
  say "Stopping the app ..."
  docker compose stop app > /dev/null 2>&1 || true
fi

LOG=$(mktemp "${TMPDIR:-/tmp}/ziffr-restore.XXXXXX")
say "Restoring $FILE (the details go to $LOG) ..."
# pg_restore exits 1 for warnings about objects the image owns; whether the data is back is decided by the checks below.
dbsh pg_restore -h 127.0.0.1 -U supabase_admin -d postgres --clean --if-exists < "$FILE" > "$LOG" 2>&1 || true

users=$(count auth.users)
metrics=$(count public.metrics)
say "Sign-in data: $users people. Metrics: $metrics."
if [ "$users" = "0" ] || [ "$metrics" = "0" ]; then
  say "Last lines of the restore:" >&2
  tail -n 20 "$LOG" >&2 || true
  fail "The restore did not bring the sign-in data and Metrics back. The app is stopped. The backup file is untouched${safety:+, and the database as it was is in $safety}: check the lines above, then run this again."
fi

say "Starting the app ..."
docker compose up -d --wait > /dev/null || fail "The app did not start after the restore. See: docker compose logs app"
say "Restored: sign-in data and Metrics are back, and the app is running. Sign in and look at a Metric you know."
[ -z "$safety" ] || say "The database as it was before is in $safety. Delete it once you are sure."
rm -f "$LOG"
