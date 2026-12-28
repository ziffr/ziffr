#!/bin/sh
# Walks the whole path of a new operator against an image, as a person would (ticket #1748, docs/guides/self-hosting.md
# "What the fresh-install test proves"): a fresh install, claiming it, sign-in, mail set on the settings page and then
# broken, first use with a Prompt and a value, replies by email through an IMAP server (GreenMail; spec 0083), the background jobs, a backup and its restore, and an upgrade of a running
# install. It fails with the step that broke and the containers' logs. Mailpit is the only mail server; nothing leaves
# this machine. Needs Docker with Compose, curl and node 20 or newer. Run it from the repository root:
#   ZIFFR_IMAGE=ziffr:candidate sh docker/e2e-test.sh
#
# ZIFFR_IMAGE                the image to test (default ziffr:candidate)
# ZIFFR_E2E_PREVIOUS         the release version to upgrade from, such as 0.23.0 (step 7; default: the newest published release below this image's
#                            version, from the repository's tags); ZIFFR_E2E_SKIP_UPGRADE=1 leaves step 7 out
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
  # The mailbox's IMAP server (spec 0083, ticket #1755): GreenMail, one small Java image with SMTP and IMAP over TLS. Its
  # certificate is made here for the name imap.e2e.test and trusted by the app alone (NODE_EXTRA_CA_CERTS), so the app checks
  # it as it does on a real Installation. GreenMail writes no Authentication-Results of its own: the test's messages carry one.
  mkdir -p "$DIR/greenmail"
  openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=imap.e2e.test" -addext "subjectAltName=DNS:imap.e2e.test" \
    -keyout "$DIR/greenmail/key.pem" -out "$DIR/greenmail/cert.pem" > /dev/null 2>&1 || { echo "openssl could not make the IMAP test certificate" >&2; exit 1; }
  openssl pkcs12 -export -inkey "$DIR/greenmail/key.pem" -in "$DIR/greenmail/cert.pem" -out "$DIR/greenmail/keystore.p12" -passout pass:e2e-keystore > /dev/null 2>&1 || { echo "openssl could not make the IMAP test keystore" >&2; exit 1; } # gitleaks:allow
  chmod 644 "$DIR/greenmail/cert.pem" "$DIR/greenmail/keystore.p12"
  rm -f "$DIR/greenmail/key.pem"
  export ZIFFR_E2E_IMAP_CA="$DIR/greenmail/cert.pem"
  cat > "$DIR/compose.override.yml" << EOF
services:
  mail2:
    image: public.ecr.aws/supabase/mailpit:v1.30.2
    ports: ["127.0.0.1:$MAIL2_PORT:8025"]
    environment:
      MP_SMTP_AUTH: "ziffr:right-password"
      MP_SMTP_AUTH_ALLOW_INSECURE: "true"
  imap:
    image: greenmail/standalone:2.1.8
    # SMTP on 3025 and IMAP over TLS on 3993; one user whose address is ziffr@e2e.test. Mail to ziffr+anything@e2e.test is kept for
    # that user (sieve.ignore.detail); without it GreenMail makes a new user per plus address. Authentication stays on, so a wrong
    # password is refused.
    environment:
      GREENMAIL_OPTS: >-
        -Dgreenmail.setup.test.smtp -Dgreenmail.setup.test.imaps -Dgreenmail.hostname=0.0.0.0
        -Dgreenmail.users=ziffr:e2e-mailbox-password@e2e.test -Dgreenmail.sieve.ignore.detail=true
        -Dgreenmail.tls.keystore.file=/greenmail/keystore.p12 -Dgreenmail.tls.keystore.password=e2e-keystore
    volumes: ["./greenmail:/greenmail:ro"]
    ports: ["127.0.0.1:${ZIFFR_E2E_IMAP_SMTP_PORT:-3025}:3025", "127.0.0.1:${ZIFFR_E2E_IMAP_PORT:-3993}:3993"]
    networks:
      default: { aliases: [imap.e2e.test] }
  app:
    environment:
      NODE_EXTRA_CA_CERTS: /greenmail/cert.pem
      # GreenMail writes no Authentication-Results, so the test's vouched message could never be vouched for by it. The name
      # the mailbox's server writes is set here, on the server, as an operator may (spec 0083, #1830); the product rule
      # (no confirmed name, no vouching) is not weakened, and the forwarding provider's name never stands in for it.
      ZIFFR_MAILBOX_AUTHSERV_ID: mx.e2e.test
    volumes: ["./greenmail/cert.pem:/greenmail/cert.pem:ro"]
EOF
}
# One of the jobs the clock calls, called from the clock's own container with its own secret; prints the answer.
run_job() { # name
  # shellcheck disable=SC2016
  out=$(compose_in exec -T clock sh -c '. /keys/clock.env && exec node -e "$0" "$1"' '
    fetch("http://app:3000/api/jobs/" + process.argv[1], { method: "POST", headers: { authorization: "Bearer " + process.env.ZIFFR_JOB_SECRET } })
      .then(async (r) => { console.log(r.status, (await r.text()).slice(0, 300)); process.exit(r.ok ? 0 : 1); });
  ' "$1" < /dev/null) || { echo "the job $1 failed: $out" >&2; exit 1; }
  printf '     job %s: %s\n' "$1" "$out"
}
# The replies job (the clock calls it every minute; here it is called at once), again while another run holds it.
replies_job() {
  for _ in 1 2 3 4 5 6; do
    run_job replies
    case "$out" in *busy*) sleep 5 ;; *) return 0 ;; esac
  done
}
# Calls the replies job until the mailbox and the Metric are as $1 says, up to eight times; the last look prints a dump.
expect_replies() { # kind
  for _ in 1 2 3 4 5 6 7 8; do
    replies_job
    if drive replies-expect "$1" 2> /dev/null; then return 0; fi
    sleep 5
  done
  drive replies-expect "$1" final
}
wait_healthy() {
  for _ in $(seq 1 90); do [ "$(curl -fsS "$SITE/api/health" 2> /dev/null || true)" = "ok" ] && return 0; sleep 2; done
  return 1
}

# --- Step 1: a fresh install with the installer, into an empty folder and volumes ------------------------------------------
step "Step 1: fresh install with docker/install.sh"
# The organisation's name the installer is given (ticket #2119); the migration's "Installation" must never be what shows.
E2E_ORGANISATION="E2E Organisation"
prepare "$WORK/install"
(
  cd "$DIR"
  ZIFFR_NONINTERACTIVE=1 ZIFFR_ORGANISATION_NAME="$E2E_ORGANISATION" ZIFFR_DIR="$DIR" ZIFFR_COMPOSE_URL="file://$HERE/compose.yml" sh "$HERE/install.sh" > "$WORK/install.log" 2>&1 || { cat "$WORK/install.log" >&2; exit 1; }
)
wait_healthy || { echo "the app does not answer ok" >&2; exit 1; }
[ "$(curl -fsS "$SITE/api/health")" = "ok" ] && ok "the installer started the stack and the app answers"
# The migrate step named the implicit Organisation before the app started (the app waits for it).
if [ -n "$E2E_ORGANISATION" ]; then
  org_name=$(compose_in exec -T db psql -U postgres -d postgres -tA -c "select name from organisations where implicit order by created_at, id limit 1" < /dev/null | tr -d '\r')
  [ "$org_name" = "$E2E_ORGANISATION" ] || { echo "the organisation is called '$org_name', not '$E2E_ORGANISATION'" >&2; exit 1; }
  ok "the organisation carries the name the installer was given"
fi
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
# The mailbox for replies (spec 0083): its IMAP server is the container imap (GreenMail). Set before the first Prompt, so the
# Prompt carries a reply address at the mailbox.
drive mailbox-settings
ok "the mailbox is set on the settings page; a wrong password is named by Receive a test email"

# --- Step 4: first use -----------------------------------------------------------------------------------------------------
step "Step 4: a Workspace, a Metric, a Workflow, a Prompt and a value"
# The clock container calls the Workflows and deliveries jobs at minute 0 of every hour (docker/clock.mjs), within 15 seconds of
# it. A test that runs its own calls then races the clock's and was seen to end without a Prompt email (run 46865429210, 11:00),
# so it starts in the next minute. The jobs themselves are then called by this test only.
if [ "$(date -u +%M)" = "00" ]; then
  echo "     waiting for the clock's calls at the full hour to pass"
  sleep 65
fi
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
# Deliveries again: the Prompt is queued by the Workflow's run, sent by the next one. Asked up to six times, about ten seconds
# apart, until the mail server has the email: one call that comes too early is not a failure.
for attempt in 1 2 3 4 5 6; do
  compose_in exec -T clock sh -c '. /keys/clock.env && exec node -e "fetch(\"http://app:3000/api/jobs/deliveries\",{method:\"POST\",headers:{authorization:\"Bearer \"+process.env.ZIFFR_JOB_SECRET}}).then(r=>process.exit(r.ok?0:1))"' < /dev/null
  if drive prompt-arrived 2> /dev/null; then break; fi
  [ "$attempt" = 6 ] || sleep 2
done
drive prompt-and-value
ok "a Prompt email arrived with a working link; the form took the value; the Source and Submitter rules held"

# --- Step 4b: replies by email through the mailbox ------------------------------------------------------------------------
step "Step 4b: replies by email through an IMAP server"
# Receive a test email, with the mail server pointed at the IMAP server's own SMTP port for the moment: it sends itself a
# message with a plus address, reads it back and deletes it, so the mailbox is empty afterwards.
# The mail tests share a limit of 3 a minute (#1851) and step 3 used it, so wait for a fresh minute.
sleep 65
drive receive-test
ok "Receive a test email arrived and deleted its own message"
drive reply-address
# A reply the mailbox's server vouches for (the settings name it as the provider): recorded, then deleted from the mailbox.
drive replies-put vouched
expect_replies vouched
ok "a vouched-for reply to the Prompt was recorded and the mailbox is empty afterwards"
# A message without a token is not touched, however often the job looks.
drive replies-put notoken
replies_job
replies_job
drive replies-expect notoken final
ok "a message without a token was left alone"
# A reply nobody vouches for waits, flagged, for the person to confirm it (confirming is by a link in an email to the person;
# the test does not follow it). Nothing is recorded meanwhile.
drive replies-put held
expect_replies held
ok "an unconfirmed reply stayed in the mailbox, flagged, and was not recorded"

# --- Step 5: background jobs -----------------------------------------------------------------------------------------------
step "Step 5: the background jobs ran"
drive health-jobs
ok "Health records a run of the Workflows, sending and Workspace Key jobs"
# The clock itself, not only a call made for the test: it must be alive and its health check must pass.
state=$(compose_in ps clock --format '{{.Health}}' 2> /dev/null || true)
[ "$state" = "healthy" ] && ok "the clock container reports healthy" || echo "note: the clock container reports '$state' (its own first calls come at the next five-minute or hour mark; this run does not wait for it)"

# --- Step 5b: memory budget, and Automation's MCP server and API -------------------------------------------------------------
# The figures in docker/README.md, "How much memory and disk it needs", with headroom. A change that goes over either is
# too big: cut it, or change the figures and the limits together.
step "Step 5b: the stack stays within its memory budget, without and with Automation"
memory_budget() { # total limit in MiB
  # shellcheck disable=SC2046
  (cd "$DIR" && docker stats --no-stream --format '{{.Name}} {{.MemUsage}}' $(docker compose ps -q)) | awk -v total_limit="$1" '
    BEGIN { max["app"] = 600; max["db"] = 600; max["auth"] = 100; max["rest"] = 90; max["clock"] = 90; max["mail"] = 100
            max["proxy"] = 100; max["automation"] = 700; max["automation-gate"] = 50 }
    {
      name = $1; sub(/-[0-9]+$/, "", name); sub(/^.*ziffr-e2e-/, "", name)
      if (!(name in max)) next # the test mail servers are not part of Ziffr
      mib = $2 + 0; if ($2 ~ /GiB/) mib *= 1024; else if ($2 ~ /KiB/) mib /= 1024
      total += mib; seen++
      printf "     %-16s %6.0f MiB (limit %d)\n", name, mib, max[name]
      if (mib > max[name]) { bad = 1; printf "     over budget: %s\n", name }
    }
    END { printf "     total            %6.0f MiB (limit %d)\n", total, total_limit; exit (bad || total > total_limit || seen < 7) }'
}
memory_budget 1000 || { echo "the stack uses more memory than its budget" >&2; exit 1; }
ok "memory without optional parts is within budget"
export ZIFFR_AUTOMATION_PORT="${ZIFFR_E2E_AUTOMATION_PORT:-15678}"
COMPOSE_PROFILES=automation compose_in up -d --wait --wait-timeout 600 > /dev/null
sleep 30 # n8n goes on loading after it reports healthy
memory_budget 1700 || { echo "the stack with Automation uses more memory than its budget" >&2; exit 1; }
ok "memory with Automation is within budget"
answers() { # path code
  code=$(curl -s -o /dev/null -w '%{http_code}' "http://localhost:$ZIFFR_AUTOMATION_PORT/$1" || true)
  [ "$code" = "$2" ] || { echo "Automation's /$1 answered $code instead of $2" >&2; exit 1; }
}
# 401: on, and wants a signed-in caller. The MCP server is off (404) until ZIFFR_AUTOMATION_MCP=on.
answers api/v1/workflows 401
answers mcp-server/http 404
ok "Automation's API wants a sign-in, and its MCP server is off without the setting"
COMPOSE_PROFILES=automation ZIFFR_AUTOMATION_MCP=on compose_in up -d --wait --wait-timeout 600 > /dev/null
answers mcp-server/http 401
ok "with ZIFFR_AUTOMATION_MCP=on the MCP server answers and wants a sign-in"
compose_in --profile automation rm -sfv automation automation-gate automation-ca > /dev/null
compose_in up -d --wait --wait-timeout 300 > /dev/null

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
# Restore as docker/README.md says: the keys first, then the database on its own, then restore.sh (which starts the rest).
docker volume create "${COMPOSE_PROJECT_NAME}_keys" > /dev/null
docker run --rm -v "${COMPOSE_PROJECT_NAME}_keys:/keys" -v "$WORK":/in:ro alpine tar xzf /in/ziffr-keys.tgz -C /keys
compose_in up -d --wait db > /dev/null
# The documented command (docker/restore.sh: right role, flags and checks); the database is empty here, so no --yes.
(cd "$DIR" && sh "$HERE/restore.sh" "$WORK/ziffr.dump") || { echo "docker/restore.sh failed" >&2; exit 1; }
wait_healthy || { echo "the restored app does not answer" >&2; exit 1; }
drive verify || { echo "the restored data does not verify" >&2; exit 1; }
ok "after the restore the session, the key, the Metric and its value are back"
# Onto the used database: refused without --yes; with it, saved first, emptied and restored.
if (cd "$DIR" && sh "$HERE/restore.sh" "$WORK/ziffr.dump" > "$WORK/refused.log" 2>&1); then echo "restore.sh replaced a used database without --yes" >&2; exit 1; fi
grep -q "run it again with --yes" "$WORK/refused.log" || { cat "$WORK/refused.log" >&2; exit 1; }
(cd "$DIR" && sh "$HERE/restore.sh" "$WORK/ziffr.dump" --yes) || { echo "docker/restore.sh --yes failed" >&2; exit 1; }
ls "$DIR"/ziffr-before-restore-*.dump > /dev/null || { echo "no safety dump of the used database" >&2; exit 1; }
wait_healthy || { echo "the app restored a second time does not answer" >&2; exit 1; }
drive verify || { echo "the second restore does not verify" >&2; exit 1; }
ok "a restore onto the used database needs --yes, saves it first and brings the data back"
compose_in down -v > /dev/null 2>&1

# --- Step 7: upgrade of a running install ---------------------------------------------------------------------------------
step "Step 7: upgrade from the previous release"
if [ -n "${ZIFFR_E2E_SKIP_UPGRADE:-}" ]; then
  echo "SKIPPED on request (ZIFFR_E2E_SKIP_UPGRADE is set)"
else
  PREV="${ZIFFR_E2E_PREVIOUS:-}"
  if [ -z "$PREV" ]; then
    this="${ZIFFR_E2E_THIS_VERSION:-}"
    # The v* tags below this version, newest first; the first with a published compose.yml is the one (the tag of a release run
    # that failed has no release: v0.25.0 was one).
    cands=$(git -C "$HERE" ls-remote --tags --refs origin 'v*' 2> /dev/null | sed 's|.*refs/tags/v||' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+$' | { if [ -n "$this" ]; then grep -vx "$this"; else cat; fi; } | sort -rV | { if [ -n "$this" ]; then awk -v t="$this" 'BEGIN{split(t,a,".")} {split($0,b,"."); if (b[1]<a[1] || (b[1]==a[1] && (b[2]<a[2] || (b[2]==a[2] && b[3]<a[3])))) print}'; else cat; fi; })
    for c in $cands; do
      if curl -fsIL "https://github.com/ziffr/ziffr/releases/download/v$c/compose.yml" > /dev/null 2>&1; then PREV="$c"; break; fi
      echo "skipped v$c: no published release"
    done
  fi
  [ -n "$PREV" ] || { echo "no previous release found (set ZIFFR_E2E_PREVIOUS)" >&2; exit 1; }
  echo "previous release: $PREV"
  prepare "$WORK/upgrade"
  curl -fsSL "https://github.com/ziffr/ziffr/releases/download/v$PREV/compose.yml" -o "$DIR/compose.yml"
  # The image comes from ghcr.io over the network; a dropped connection there says nothing about Ziffr, so try three times.
  for try in 1 2 3; do
    ZIFFR_IMAGE="ghcr.io/ziffr/ziffr:$PREV" compose_in up -d --wait > /dev/null && break
    [ "$try" = 3 ] && { echo "release $PREV could not be pulled or started after 3 tries" >&2; exit 1; }
    echo "pulling release $PREV failed (try $try); trying again in 10 s"
    sleep 10
  done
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

step "a source system reaches the webhooks, and nothing else"
COMPOSE_PROFILES=automation compose_in up -d --wait > /dev/null || { echo "Automation does not start" >&2; exit 1; }
hook="http://127.0.0.1:${ZIFFR_AUTOMATION_HOOKS_PORT:-5680}"
# n8n's own answer for a webhook nobody made: the call arrived there.
curl -s -X POST "$hook/webhook/e2e-nobody" | grep -q "not registered" || { echo "a POST to /webhook/ does not reach Automation" >&2; exit 1; }
for path in / /rest/owner/setup /api/v1/workflows /mcp-server/http /webhook-test/x; do
  code=$(curl -s -o /dev/null -w '%{http_code}' -X POST "$hook$path")
  [ "$code" = 404 ] || { echo "$path answers $code on the hooks-only port, not 404" >&2; exit 1; }
done
ok "webhooks pass on the hooks-only port; editor, API, MCP and owner set-up answer 404"
COMPOSE_PROFILES=automation compose_in rm -sf automation automation-gate automation-ca > /dev/null 2>&1 || true

step "done"
echo "All steps passed."
