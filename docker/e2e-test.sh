#!/bin/sh
# Walks the whole path of a new operator against an image, as a person would (ticket #1748, docs/guides/self-hosting.md
# "What the fresh-install test proves"): a fresh install, claiming it, sign-in, mail set on the settings page and then
# broken, first use with a Prompt and a value, the background jobs, a backup and its restore, and an upgrade of a running
# install. It fails with the step that broke and the containers' logs. Mailpit is the only mail server; nothing leaves
# this machine. Needs Docker with Compose, curl and node 20 or newer. Run it from the repository root:
#   ZIFFR_IMAGE=ziffr:candidate sh docker/e2e-test.sh
#
# ZIFFR_IMAGE                the image to test (default ziffr:candidate)
# ZIFFR_E2E_PREVIOUS         the release version to upgrade from, such as 0.23.0 (step 7; default: the newest v* tag
#                            below this image's, from the repository's tags); ZIFFR_E2E_SKIP_UPGRADE=1 leaves step 7 out
# ZIFFR_E2E_HTTP_PORT        the port of the proxy (default 80); ZIFFR_E2E_MAIL_PORT, ZIFFR_E2E_MAIL2_PORT: the two inboxes
# ZIFFR_E2E_KEEP=1           leaves the containers running at the end, for looking
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
IMAGE="${ZIFFR_IMAGE:-ziffr:candidate}"
PORT="${ZIFFR_E2E_HTTP_PORT:-80}"
MAIL_PORT="${ZIFFR_E2E_MAIL_PORT:-8025}"
MAIL2_PORT="${ZIFFR_E2E_MAIL2_PORT:-8026}"
if [ "$PORT" = "80" ]; then SITE="http://localhost"; else SITE="http://localhost:$PORT"; fi
WORK=$(mktemp -d "${TMPDIR:-/tmp}/ziffr-e2e.XXXXXX")
export COMPOSE_PROJECT_NAME=ziffr-e2e
export ZIFFR_IMAGE="$IMAGE"
export ZIFFR_E2E_SITE="$SITE" ZIFFR_E2E_MAILPIT="http://127.0.0.1:$MAIL_PORT" ZIFFR_E2E_MAILPIT2="http://127.0.0.1:$MAIL2_PORT"
export ZIFFR_E2E_STATE="$WORK/state.json"
STEP="(before step 1)"
DIR=""

step() { STEP="$1"; printf '\n== %s\n' "$1"; }
ok() { printf 'ok   %s\n' "$1"; }
drive() { node "$HERE/e2e-drive.mjs" "$@"; }
compose_in() { (cd "$DIR" && docker compose "$@"); }

# The step that broke, and what the containers said.
fail_exit() {
  code=$?
  trap - EXIT
  if [ "$code" -ne 0 ]; then
    printf '\nFAIL at %s\n' "$STEP" >&2
    if [ -n "$DIR" ] && [ -f "$DIR/compose.yml" ]; then
      echo "--- container logs (last 60 lines each) ---" >&2
      compose_in ps -a >&2 || true
      compose_in logs --tail 60 >&2 || true
    fi
  fi
  if [ -z "${ZIFFR_E2E_KEEP:-}" ] && [ -n "$DIR" ] && [ -f "$DIR/compose.yml" ]; then compose_in down -v > /dev/null 2>&1 || true; fi
  [ -n "${ZIFFR_E2E_KEEP:-}" ] || rm -rf "$WORK"
  exit "$code"
}
trap fail_exit EXIT

command -v docker > /dev/null 2>&1 || { echo "Docker is needed." >&2; exit 1; }
command -v node > /dev/null 2>&1 || { echo "node is needed." >&2; exit 1; }
if docker compose -p "$COMPOSE_PROJECT_NAME" ps -q 2> /dev/null | grep -q .; then echo "A stack named $COMPOSE_PROJECT_NAME is already running; stop it first." >&2; exit 1; fi

# A folder as an operator has one: compose.yml next to a .env. The private-host line is what an operator whose mail server
# is inside their own network sets; a second Mailpit (mail2, with a login) stands for that mail server, so what reaches it
# was sent by what the settings page saved, and what reaches the first one by the defaults.
prepare() { # folder
  DIR="$1"
  mkdir -p "$DIR"
  cat > "$DIR/.env" << EOF
ZIFFR_HTTP_PORT=$PORT
ZIFFR_HTTPS_PORT=${ZIFFR_E2E_HTTPS_PORT:-8443}
ZIFFR_MAIL_PORT=$MAIL_PORT
ZIFFR_ALLOW_PRIVATE_MAIL_HOST=1
EOF
  cat > "$DIR/compose.override.yml" << EOF
services:
  mail2:
    image: public.ecr.aws/supabase/mailpit:v1.30.2
    ports: ["127.0.0.1:$MAIL2_PORT:8025"]
    environment:
      MP_SMTP_AUTH: "ziffr:right-password"
      MP_SMTP_AUTH_ALLOW_INSECURE: "true"
EOF
}
wait_healthy() {
  for _ in $(seq 1 90); do [ "$(curl -fsS "$SITE/api/health" 2> /dev/null || true)" = "ok" ] && return 0; sleep 2; done
  return 1
}

# --- Step 1: a fresh install with the installer, into an empty folder and volumes ------------------------------------------
step "Step 1: fresh install with docker/install.sh"
prepare "$WORK/install"
(
  cd "$DIR"
  ZIFFR_NONINTERACTIVE=1 ZIFFR_DIR="$DIR" ZIFFR_COMPOSE_URL="file://$HERE/compose.yml" sh "$HERE/install.sh" > "$WORK/install.log" 2>&1 || { cat "$WORK/install.log" >&2; exit 1; }
)
wait_healthy || { echo "the app does not answer ok" >&2; exit 1; }
[ "$(curl -fsS "$SITE/api/health")" = "ok" ] && ok "the installer started the stack and the app answers"
ZIFFR_MAILPIT_URL="$ZIFFR_E2E_MAILPIT" sh "$HERE/smoke-test.sh" "$SITE" > "$WORK/smoke.log" 2>&1 || { cat "$WORK/smoke.log" >&2; exit 1; }
ok "the smoke test's checks pass on the fresh install"

# --- Step 2: claim with the setup code, sign in through the mailed link ----------------------------------------------------
step "Step 2: claim the Installation and sign in through the emailed link"
code=$(compose_in logs app 2> /dev/null | sed -n 's/.*enter the setup code \([A-Za-z0-9-]*\).*/\1/p' | tail -n 1)
[ -n "$code" ] || { echo "no setup code in the app's log" >&2; exit 1; }
ok "the setup code is in the server log"
ZIFFR_E2E_SETUP_CODE="$code" drive claim
ok "signed in through the link to a session, claimed the Installation with the code"

# --- Step 3: mail as an operator sets it up, then broken -------------------------------------------------------------------
step "Step 3: mail set on the settings page, its test email, and broken"
drive mail
ok "the test email arrived at the saved mail server; a wrong password and a wrong host are named on the settings page"

# --- Step 4: first use -----------------------------------------------------------------------------------------------------
step "Step 4: a Workspace, a Metric, a Workflow, a Prompt and a value"
drive first-use
# The jobs the clock calls, called from the clock's own container with its own secret, so the Prompt need not wait for the hour.
JOBS="workflows deliveries workspace-keys heads-ups retention"
for job in $JOBS; do
  # shellcheck disable=SC2016
  out=$(compose_in exec -T clock sh -c '. /keys/clock.env && exec node -e "$0" "$1"' '
    fetch("http://app:3000/api/jobs/" + process.argv[1], { method: "POST", headers: { authorization: "Bearer " + process.env.ZIFFR_JOB_SECRET } })
      .then(async (r) => { console.log(r.status, (await r.text()).slice(0, 160)); process.exit(r.ok ? 0 : 1); });
  ' "$job" < /dev/null) || { echo "the job $job failed: $out" >&2; exit 1; }
  printf '     job %s: %s\n' "$job" "$out"
done
# Deliveries again: the Prompt is queued by the Workflow's run, sent by the next one.
compose_in exec -T clock sh -c '. /keys/clock.env && exec node -e "fetch(\"http://app:3000/api/jobs/deliveries\",{method:\"POST\",headers:{authorization:\"Bearer \"+process.env.ZIFFR_JOB_SECRET}}).then(r=>process.exit(r.ok?0:1))"' < /dev/null
drive prompt-and-value
ok "a Prompt email arrived with a working link; the form took the value; the Source and Submitter rules held"

# --- Step 5: background jobs -----------------------------------------------------------------------------------------------
step "Step 5: the background jobs ran"
drive health-jobs
ok "Health records a run of the Workflows, sending and Workspace Key jobs"
# The clock itself, not only a call made for the test: it must be alive and its health check must pass.
state=$(compose_in ps clock --format '{{.Health}}' 2> /dev/null || true)
[ "$state" = "healthy" ] && ok "the clock container reports healthy" || echo "note: the clock container reports '$state' (its own first calls come at the next five-minute or hour mark; this run does not wait for it)"

# --- Step 6: backup, wipe, restore -----------------------------------------------------------------------------------------
step "Step 6: backup, wipe and restore"
compose_in exec -T db pg_dump -U postgres -d postgres --format custom > "$WORK/ziffr.dump"
[ -s "$WORK/ziffr.dump" ] || { echo "the dump is empty" >&2; exit 1; }
docker run --rm -v "${COMPOSE_PROJECT_NAME}_keys:/keys:ro" -v "$WORK":/out alpine tar czf /out/ziffr-keys.tgz -C /keys .
[ -s "$WORK/ziffr-keys.tgz" ] || { echo "the keys archive is empty" >&2; exit 1; }
ok "dump and keys archive taken as docker/README.md says"
compose_in down -v > /dev/null 2>&1
if docker volume ls -q | grep -q "^${COMPOSE_PROJECT_NAME}_"; then echo "the volumes were not wiped" >&2; exit 1; fi
ok "everything wiped, volumes included"
# Restore as docker/README.md says: the keys first, then the database on its own, then the rest.
docker volume create "${COMPOSE_PROJECT_NAME}_keys" > /dev/null
docker run --rm -v "${COMPOSE_PROJECT_NAME}_keys:/keys" -v "$WORK":/in:ro alpine tar xzf /in/ziffr-keys.tgz -C /keys
compose_in up -d --wait db > /dev/null
# As the image's superuser (supabase_admin, same password): the `postgres` role may not touch the auth schema, so a
# restore as it loses the sign-in data and every table it cannot create (found by this test; docker/README.md says
# only "try a restore once"). Owners are kept as dumped.
compose_in exec -T db sh -c '. /keys/db.env && PGPASSWORD="$POSTGRES_PASSWORD" exec pg_restore -h 127.0.0.1 -U supabase_admin -d postgres --clean --if-exists' < "$WORK/ziffr.dump" > "$WORK/restore.log" 2>&1 || {
  # pg_restore exits 1 for warnings about objects the image owns; what matters is below. Show it if the check fails.
  true
}
# What the restore brought back, before anything starts on top of it (shown in the log; the checks come after).
echo "--- pg_restore: error lines by kind ---"
grep 'pg_restore: error' "$WORK/restore.log" | sed 's/^pg_restore: error: //' | cut -c1-140 | sort | uniq -c | sort -rn | head -12 || true
compose_in exec -T db sh -c '. /keys/db.env && PGPASSWORD="$POSTGRES_PASSWORD" exec psql -h 127.0.0.1 -U supabase_admin -d postgres -Atc "$0"'  "select 'auth.users', count(*) from auth.users union all select 'auth.sessions', count(*) from auth.sessions union all select 'auth.schema_migrations', count(*) from auth.schema_migrations union all select 'public.metrics', count(*) from public.metrics" 2>&1 || true
compose_in up -d --wait > /dev/null || { echo "the restored stack does not start" >&2; tail -n 30 "$WORK/restore.log" >&2; exit 1; }
wait_healthy || { echo "the restored app does not answer" >&2; exit 1; }
drive verify || { echo "--- pg_restore said ---" >&2; tail -n 30 "$WORK/restore.log" >&2; exit 1; }
ok "after the restore the session, the key, the Metric and its value are back"
compose_in down -v > /dev/null 2>&1

# --- Step 7: upgrade of a running install ---------------------------------------------------------------------------------
step "Step 7: upgrade from the previous release"
if [ -n "${ZIFFR_E2E_SKIP_UPGRADE:-}" ]; then
  echo "SKIPPED on request (ZIFFR_E2E_SKIP_UPGRADE is set)"
else
  PREV="${ZIFFR_E2E_PREVIOUS:-}"
  if [ -z "$PREV" ]; then
    this="${ZIFFR_E2E_THIS_VERSION:-}"
    PREV=$(git -C "$HERE" ls-remote --tags --refs origin 'v*' 2> /dev/null | sed 's|.*refs/tags/v||' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | { if [ -n "$this" ]; then grep -vx "$this"; else cat; fi; } | sort -V | { if [ -n "$this" ]; then awk -v t="$this" 'BEGIN{n=split(t,a,".")} {split($0,b,"."); if (b[1]<a[1] || (b[1]==a[1] && (b[2]<a[2] || (b[2]==a[2] && b[3]<a[3])))) last=$0} END{print last}'; else tail -n 1; fi; })
  fi
  [ -n "$PREV" ] || { echo "no previous release found (set ZIFFR_E2E_PREVIOUS)" >&2; exit 1; }
  echo "previous release: $PREV"
  prepare "$WORK/upgrade"
  curl -fsSL "https://github.com/ziffr/ziffr/releases/download/v$PREV/compose.yml" -o "$DIR/compose.yml"
  ZIFFR_IMAGE="ghcr.io/ziffr/ziffr:$PREV" compose_in up -d --wait > /dev/null
  wait_healthy || { echo "release $PREV does not start" >&2; exit 1; }
  ok "release $PREV runs"
  drive seed-light
  ok "on $PREV: signed in, a Workspace, a key, a Metric and a value"
  # The upgrade as docker/README.md says: the new compose.yml, the new image, `up -d`.
  cp "$HERE/compose.yml" "$DIR/compose.yml"
  ZIFFR_IMAGE="$IMAGE" compose_in pull --ignore-pull-failures > /dev/null 2>&1 || true
  ZIFFR_IMAGE="$IMAGE" compose_in up -d --wait > /dev/null || { echo "the upgrade does not start" >&2; exit 1; }
  wait_healthy || { echo "the upgraded app does not answer" >&2; exit 1; }
  drive verify
  ok "after the upgrade the session, the key, the Metric and its value survive"
  drive sign-in-again
  ok "a new sign-in works on the upgraded install"
fi

step "done"
echo "All steps passed."
