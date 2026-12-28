#!/bin/sh
# Restores a Ziffr backup (ticket #1762, docker/README.md "Backups"): stops everything but the database, restores the
# database dump as the database's own superuser, checks that the restore had no errors and that row level security,
# sign-in data and Metrics are back as the dump has them, and only then starts Ziffr again.
# Run it in the folder of compose.yml:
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
# It never drops data silently: if the database already holds Metrics or people it stops and says so, unless you add
# --yes, and it empties nothing before the safety dump was read back.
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
docker compose up -d --wait db > /dev/null || fail "The database did not start. See: docker compose logs db. Nothing was changed."

# One database call as the superuser. The password is read inside the container; it never appears here.
dbsh() { docker compose exec -T db sh -c '. /keys/db.env && PGPASSWORD="$POSTGRES_PASSWORD" exec "$@"' sh "$@"; }
sql() { dbsh psql -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -Atc "$1"; }
# t or f: whether the table exists. Anything else, or a failed call, is a failure: it is never read as "empty".
exists() { # table
  answer=$(sql "select to_regclass('$1') is not null") || return 1
  case "$answer" in t | f) printf '%s\n' "$answer" ;; *) return 1 ;; esac
}
count() { # table -> number of rows, 0 when the table does not exist
  there=$(exists "$1") || return 1
  [ "$there" = t ] || { echo 0; return 0; }
  rows=$(sql "select count(*) from $1") || return 1
  case "$rows" in '' | *[!0-9]*) return 1 ;; *) echo "$rows" ;; esac
}

# Is the file a dump with sign-in data and Metrics in it? Checked before anything is stopped or replaced.
docker compose exec -T db pg_restore -f /dev/null < "$FILE" > /dev/null 2>&1 &&
  contents=$(docker compose exec -T db pg_restore -l < "$FILE") ||
  fail "$FILE is not a Ziffr database dump (made with pg_dump --format custom). Nothing was changed."
for table in "auth users" "public metrics"; do
  case "$contents" in
    *" TABLE DATA $table "*) ;;
    *) fail "$FILE holds no data of the table $(printf '%s' "$table" | tr ' ' .), so it is not a whole Ziffr backup. Nothing was changed." ;;
  esac
done

# How many rows the dump holds of a table. Fails unless the dump's data of it was read to its end.
dumped() { # schema table
  docker compose exec -T db pg_restore --data-only -n "$1" -t "$2" -f - < "$FILE" |
    awk 'on && $0 == "\\." { on = 0; whole = 1; next } on { rows++ } /^COPY / { on = 1 } END { if (!whole) exit 1; print rows + 0 }'
}
dump_users=$(dumped auth users) && dump_metrics=$(dumped public metrics) ||
  fail "The sign-in data and Metrics in $FILE could not be read. Nothing was changed."

asked="The database could not be asked what it holds. Nothing was changed."
have=$(count public.metrics) || fail "$asked"
people=$(count auth.users) || fail "$asked"
used=$(exists supabase_migrations.schema_migrations) || fail "$asked"
if { [ "$have" != 0 ] || [ "$people" != 0 ]; } && [ -z "$YES" ]; then
  fail "The database already holds $have Metrics and $people people, and a restore replaces them. Nothing was changed. If that is what you want, run it again with --yes."
fi
[ "$have" = 0 ] && [ "$people" = 0 ] || used=t

# Everything but the database stops, so that nothing writes while the safety dump is taken and the data is replaced.
running=$(docker compose ps --status running --services) || fail "Could not list the running services. Nothing was changed."
others=$(printf '%s\n' "$running" | grep -vx db) || others=""
start_others() { [ -z "$others" ] || docker compose start $others > /dev/null 2>&1 || say "Start Ziffr again with: docker compose up -d --wait" >&2; }
volume=""
if [ "$used" = t ]; then
  db=$(docker compose ps -q db | head -n 1)
  volume=$(docker inspect -f '{{range .Mounts}}{{if and (eq .Destination "/var/lib/postgresql/data") (eq .Type "volume")}}{{.Name}}{{end}}{{end}}' "$db")
  [ -n "$volume" ] || fail "The database's data is not in a Docker volume, so it cannot be emptied here. Empty its folder yourself, start it (docker compose up -d --wait db) and run this again. Nothing was changed."
fi
say "Stopping Ziffr (the database stays up) ..."
# The names are Compose service names, so they are split on purpose.
[ -z "$others" ] || docker compose stop $others > /dev/null 2>&1 ||
  { start_others; fail "Ziffr could not be stopped. Nothing was changed."; }

if [ "$used" = t ]; then
  safety="ziffr-before-restore-$(date +%F-%H%M%S).dump"
  say "Saving the database as it is now to $safety ..."
  (umask 077 && docker compose exec -T db pg_dump -U postgres -d postgres --format custom > "$safety") &&
    [ -s "$safety" ] && docker compose exec -T db pg_restore -f /dev/null < "$safety" ||
    { rm -f "$safety"; start_others; fail "The database as it is could not be saved. Nothing was changed."; }
  say "Emptying the database ..."
  docker compose stop > /dev/null 2>&1 && docker compose rm -sf db > /dev/null 2>&1 && docker volume rm "$volume" > /dev/null ||
    fail "The database could not be emptied. Its data is in $safety. Start Ziffr again with docker compose up -d --wait."
  docker compose up -d --wait db > /dev/null || fail "The empty database did not start. Your data is in $safety and $FILE."
fi

LOG=$(mktemp "${TMPDIR:-/tmp}/ziffr-restore.XXXXXX")
# Ziffr is not started: what is wrong, where the details and the data as it was are.
stopped() { # sentence
  say "Last lines of the restore (all of it is in $LOG):" >&2
  tail -n 20 "$LOG" >&2 || true
  fail "$1 Ziffr is stopped. The backup file is untouched${safety:+, and the database as it was is in $safety}: check the lines above, then run this again."
}
say "Restoring $FILE (the details go to $LOG) ..."
# A restore into the empty database of the image Ziffr ships reports no error at all, so any error is one.
status=0
dbsh pg_restore -h 127.0.0.1 -U supabase_admin -d postgres --clean --if-exists < "$FILE" > "$LOG" 2>&1 || status=$?
[ "$status" = 0 ] || stopped "pg_restore did not finish cleanly (exit status $status)."

# Row level security decides who sees what, so every table and policy the dump protects must be protected again.
wanted=$(printf '%s\n' "$contents" | awk '
  $4 == "ROW" && $5 == "SECURITY" { print "table " $6 " " $7 }
  $4 == "POLICY" { line = "policy " $5 " " $6; for (i = 7; i < NF; i++) line = line " " $i; print line }')
there=$(sql "select 'table ' || n.nspname || ' ' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relrowsecurity
  union all select 'policy ' || schemaname || ' ' || tablename || ' ' || policyname from pg_policies") ||
  stopped "The database could not be asked whether row level security is back."
missing=""
if [ -n "$wanted" ]; then
  missing=$(printf '%s\n' "$wanted" | grep -vxF -e "$there") || [ $? = 1 ] || stopped "Row level security could not be compared."
fi
if [ -n "$missing" ]; then
  printf '%s\n' "$missing" | head -n 20 >&2
  stopped "Row level security is missing after the restore (above: what the dump has and the database has not)."
fi

users=$(count auth.users) || users="unknown"
metrics=$(count public.metrics) || metrics="unknown"
say "Sign-in data: $users people. Metrics: $metrics."
[ "$users $metrics" = "$dump_users $dump_metrics" ] ||
  stopped "The restore did not bring the sign-in data and Metrics back: the backup holds $dump_users people and $dump_metrics Metrics."

say "Starting Ziffr ..."
docker compose up -d --wait > /dev/null || fail "The app did not start after the restore. See: docker compose logs app. The restore's log is $LOG."
rm -f "$LOG"
say "Restored: sign-in data and Metrics are back, and the app is running. Sign in and look at a Metric you know."
[ -z "$safety" ] || say "The database as it was before is in $safety. Delete it once you are sure."
