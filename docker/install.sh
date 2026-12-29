#!/bin/sh
# Ziffr's installer (spec 0015, docker/README.md): asks for a folder, the domain and the mail server, downloads
# Ziffr's compose.yml and update.sh into the folder, writes .env next to it and starts Ziffr. It downloads nothing else and
# runs nothing else it downloads. Run it again in the same folder and it keeps the .env there.
#
#   curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/install.sh | sh
#
# Without a terminal to ask in (CI, a provisioning script), it takes ZIFFR_DIR, ZIFFR_DOMAIN, ZIFFR_SMTP_URL,
# ZIFFR_MAIL_FROM and ZIFFR_ORGANISATION_NAME (what the organisation is called) from the environment.
# ZIFFR_AUTOMATION=1 also runs Automation (it runs on n8n), with ZIFFR_AUTOMATION_DOMAIN and, for its owner account,
# ZIFFR_AUTOMATION_OWNER_EMAIL and ZIFFR_AUTOMATION_OWNER_PASSWORD. Without a domain, set NGROK_TUNNEL to yes and give your ngrok token
# (and, if you know it, NGROK_DOMAIN) and the two owner settings adds an ngrok tunnel to Automation's webhooks and forms
# alone. A token that is only set in the environment opens nothing.
set -eu

# The release writes its version here in the copy it attaches (scripts/release-files.mjs); on main it is a placeholder.
ZIFFR_VERSION=0.0.0-dev
# The public key of Ziffr's releases, written here by the same step; empty while releases are not signed.
ZIFFR_RELEASE_KEY=""
# Where this version's files and its signed release.json are; the developer stack passes its own.
RELEASE_BASE="${ZIFFR_RELEASE_BASE:-https://github.com/ziffr/ziffr/releases/download/v${ZIFFR_VERSION}}"
COMPOSE_URL="${ZIFFR_COMPOSE_URL:-$RELEASE_BASE/compose.yml}"
UPDATE_URL="${ZIFFR_UPDATE_URL:-$RELEASE_BASE/update.sh}"

say() { printf '%s\n' "$*"; }
fail() { printf 'Ziffr installer: %s\n' "$*" >&2; exit 1; }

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

# Asks on the terminal even when this script itself arrives on standard input (curl … | sh).
ask() { # question default -> answer
  if [ -r /dev/tty ] && [ -z "${ZIFFR_NONINTERACTIVE:-}" ]; then
    printf '%s [%s]: ' "$1" "$2" > /dev/tty
    IFS= read -r answer < /dev/tty || answer=""
    [ -n "$answer" ] || answer="$2"
  else
    answer="$2"
  fi
  printf '%s' "$answer"
}

# A public tunnel is only ever opened on purpose: a person types a token or says yes, or NGROK_TUNNEL=yes says so. That
# NGROK_AUTHTOKEN is set is not a choice. Sets ngrok_token, empty for no tunnel.
choose_tunnel() {
  ngrok_token=""
  if [ -r /dev/tty ] && [ -z "${ZIFFR_NONINTERACTIVE:-}" ]; then
    say "A source system can report changes to Automation through an ngrok tunnel: it reaches the webhooks and forms only,"
    say "and the traffic passes ngrok. It needs a free ngrok account: https://dashboard.ngrok.com/get-started/your-authtoken"
    if [ -n "${NGROK_AUTHTOKEN:-}" ]; then
      case "$(ask "An ngrok authtoken is set here. Open a public tunnel with it? y/N" "N")" in
        [Yy]*) ngrok_token="$NGROK_AUTHTOKEN" ;;
      esac
    else
      ngrok_token=$(ask_secret "ngrok authtoken (empty for no tunnel)" "")
    fi
  elif [ "${NGROK_TUNNEL:-}" = "yes" ]; then
    [ -n "${NGROK_AUTHTOKEN:-}" ] || fail "NGROK_TUNNEL=yes needs NGROK_AUTHTOKEN."
    ngrok_token="$NGROK_AUTHTOKEN"
  fi
  [ -n "$ngrok_token" ] || return 0
  case "$ngrok_token" in
    *[!A-Za-z0-9_-]*) fail "That is not an ngrok authtoken." ;;
  esac
  case "${NGROK_DOMAIN:-}" in
    *[!A-Za-z0-9.-]*) fail "Give NGROK_DOMAIN as a host name alone, such as name.ngrok-free.app." ;;
  esac
}

# The owner account of Automation. Sets automation_email (empty for none) and automation_password.
ask_owner() {
  automation_email=$(ask "Email address of the Automation owner" "${ZIFFR_AUTOMATION_OWNER_EMAIL:-}")
  [ -n "$automation_email" ] || return 0
  case "$automation_email" in
    *\'* | *[[:space:]]*) fail "That is not an email address." ;;
    *@*) ;;
    *) fail "That is not an email address." ;;
  esac
  automation_password=$(ask_secret "Password for it, 12 characters or more" "${ZIFFR_AUTOMATION_OWNER_PASSWORD:-}")
  [ "$(printf '%s' "$automation_password" | wc -m | tr -d ' ')" -ge 12 ] || fail "The password needs 12 characters or more."
}

# A password, not shown while it is typed. Without a terminal it is the default.
ask_secret() { # question default -> answer
  if [ -r /dev/tty ] && [ -z "${ZIFFR_NONINTERACTIVE:-}" ]; then
    printf '%s: ' "$1" > /dev/tty
    stty -echo < /dev/tty
    IFS= read -r answer < /dev/tty || answer=""
    stty echo < /dev/tty
    printf '\n' > /dev/tty
    [ -n "$answer" ] || answer="$2"
  else
    answer="$2"
  fi
  printf '%s' "$answer"
}

automation_email=""
automation_password=""
ngrok_token=""

say "Ziffr installer (version ${ZIFFR_VERSION})"
say "Ziffr is source-available under the Business Source License 1.1: you may run it for your own organisation,"
say "but not offer it to others as a hosted or managed service. Details: https://github.com/ziffr/ziffr/blob/v${ZIFFR_VERSION}/docs/guides/self-hosting.md#the-license"

command -v docker > /dev/null 2>&1 || fail "Docker is needed: https://docs.docker.com/get-docker/"
docker compose version > /dev/null 2>&1 || fail "Docker Compose 2.24 or newer is needed (docker compose version)."
command -v curl > /dev/null 2>&1 || fail "curl is needed."

dir=$(ask "Folder for Ziffr" "${ZIFFR_DIR:-./ziffr}")
mkdir -p "$dir"
cd "$dir"

if [ -f .env ]; then
  [ -n "${ZIFFR_DEV_STACK:-}" ] || say "Keeping the settings in $(pwd)/.env."
else
  domain=$(ask "Domain, pointed at this machine (empty for http://localhost)" "${ZIFFR_DOMAIN:-}")
  case "$domain" in
    *://* | */*) fail "Give the domain alone, such as ziffr.example.com, without https:// or a path." ;;
  esac
  smtp=$(ask "Mail server, as smtps://user:password@host:465 (empty to catch emails in Mailpit)" "${ZIFFR_SMTP_URL:-}")
  demo=""
  if [ -n "$domain" ]; then
    # On a server, Mailpit's inbox can be read by anyone with a shell on it, and its links sign them in as anyone.
    if [ -z "$smtp" ]; then
      say "On a server, sign-in links in Mailpit can be read by anyone with a shell on this machine."
      smtp=$(ask "Mail server, as smtps://user:password@host:465 (empty only to try it alone)" "")
      [ -n "$smtp" ] || say "WARNING: no mail server. Set ZIFFR_SMTP_URL before anyone else signs in."
    fi
    # The demo lets visitors look around without an account; on a domain it is off unless asked for.
    case "$(ask "Offer the demo to visitors without an account? (y/N)" "${ZIFFR_DEMO:-n}")" in
      y | Y | yes | 1) demo=1 ;;
    esac
  fi
  # What the organisation is called, shown to everyone in Ziffr. Only asked with a terminal; empty keeps the default.
  orgname=$(ask "What is your organisation called? (press Enter to skip)" "${ZIFFR_ORGANISATION_NAME:-}")
  orgname=$(printf '%s' "$orgname" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
  if [ -n "$orgname" ]; then
    # Control characters (tabs, escapes) are refused here with a plain message; docker/init.mjs checks the same again.
    if printf '%s' "$orgname" | LC_ALL=C grep -q '[[:cntrl:]]'; then
      fail "The organisation name cannot contain tabs or other control characters."
    fi
    [ "$(printf '%s' "$orgname" | wc -m | tr -d ' ')" -le 80 ] || fail "The organisation name can have at most 80 characters."
    case "$orgname" in
      *\'*) fail "The organisation name cannot contain a single quote; set it in the settings file by hand." ;;
    esac
  fi
  from=""
  if [ -n "$smtp" ]; then
    from=$(ask "Sender" "${ZIFFR_MAIL_FROM:-Ziffr <ziffr@${domain:-localhost}>}")
  fi
  # Single quotes in the settings file keep a password's # or $ as they are.
  case "$smtp$from" in
    *\'*) fail "The mail settings cannot contain a single quote; write them into the settings file by hand." ;;
  esac
  automation=""
  automation_domain=""
  say "Automation is n8n. n8n is not part of Ziffr: another company makes it, and Ziffr sets it up for your convenience."
  say "You use it under n8n's own terms, and following them is your responsibility. It is free for your own organisation's"
  say "internal use and for personal, non-commercial use; you may not sell it or offer it to others as a service."
  say "n8n can change its terms at any time. Check the current ones, and that your use complies:"
  say "  https://docs.n8n.io/sustainable-use-license/"
  case "$(ask "Also run Automation, to build flows that send values to Ziffr and receive its events? (y/N)" "${ZIFFR_AUTOMATION:-n}")" in
    y | Y | yes | 1) automation=1 ;;
  esac
  if [ -n "$automation" ]; then
    say "You chose Automation: you run n8n under its Sustainable Use License."
    if [ -n "$domain" ]; then
      automation_domain=$(ask "Name for Automation, also pointed at this machine" "${ZIFFR_AUTOMATION_DOMAIN:-automation.${domain}}")
      case "$automation_domain" in
        "$domain" | *[!A-Za-z0-9.-]*) fail "Give Automation a host name of its own, such as automation.example.com." ;;
      esac
      # The first visitor to a new n8n can claim it, so it is public only once its owner account exists.
      say "Its owner account is made now, so that nobody else can claim it. Leave the email empty to keep it private."
      ask_owner
    else
      # Only a machine without a domain needs a tunnel.
      choose_tunnel
      # The tunnel is not opened before the owner account is claimed.
      if [ -n "$ngrok_token" ]; then
        say "Before the tunnel opens, Automation gets its owner account. Leave the email empty for no tunnel."
        ask_owner
        if [ -z "$automation_email" ]; then
          say "No owner account, so no tunnel. See \"A tunnel with ngrok\" in docker/README.md."
          ngrok_token=""
        fi
      fi
    fi
  fi
  umask 077
  {
    say "# Ziffr's settings (docker/README.md lists them all). The keys are made on the first start and kept in the"
    say "# Docker volume ziffr_keys: back it up with ziffr_db."
    say "ZIFFR_DOMAIN=${domain}"
    [ -z "$orgname" ] || say "ZIFFR_ORGANISATION_NAME='${orgname}'"
    [ -z "$demo" ] || say "ZIFFR_DEMO=1"
    [ -z "$automation" ] || say "COMPOSE_PROFILES=automation${ngrok_token:+,tunnel}"
    # Only in a settings file the installer makes: an upgrade never switches n8n's MCP server on by itself.
    [ -z "$automation" ] || say "ZIFFR_AUTOMATION_MCP=on"
    [ -z "$ngrok_token" ] || say "NGROK_AUTHTOKEN=${ngrok_token}"
    [ -z "$ngrok_token" ] || [ -z "${NGROK_DOMAIN:-}" ] || say "NGROK_DOMAIN=${NGROK_DOMAIN}"
    [ -z "$automation_domain" ] || say "ZIFFR_AUTOMATION_DOMAIN=${automation_domain}"
    if [ -n "$smtp" ]; then
      say "ZIFFR_SMTP_URL='${smtp}'"
      say "ZIFFR_MAIL_FROM='${from}'"
    fi
  } > .env
  say "Wrote $(pwd)/.env."
fi

signed=$(mktemp -d)
signed_release "$RELEASE_BASE" "$signed" "$ZIFFR_VERSION" || fail "Ziffr was not installed."
curl -fsSL "$COMPOSE_URL" -o compose.yml.download || fail "Could not download ${COMPOSE_URL}."
# An address you chose yourself is yours to vouch for.
if [ "$COMPOSE_URL" = "$RELEASE_BASE/compose.yml" ]; then
  checked "$signed" compose.yml compose.yml.download || { rm -rf compose.yml.download "$signed"; fail "Ziffr was not installed."; }
elif checking; then
  say "compose.yml comes from ZIFFR_COMPOSE_URL, so its signature is not checked."
fi
mv compose.yml.download compose.yml
[ -n "${ZIFFR_DEV_STACK:-}" ] || say "Wrote $(pwd)/compose.yml."

# The script that updates this Installation later (docker/README.md, "Upgrading"). A source checkout has no release to
# take it from; a failed download does not stop the install.
if [ "$ZIFFR_VERSION" != 0.0.0-dev ] || [ -n "${ZIFFR_UPDATE_URL:-}" ]; then
  if curl -fsSL "$UPDATE_URL" -o update.sh.download; then
    [ "$UPDATE_URL" != "$RELEASE_BASE/update.sh" ] || checked "$signed" update.sh update.sh.download ||
      { rm -rf update.sh.download "$signed"; fail "Ziffr was not started."; }
    mv update.sh.download update.sh
  else
    rm -f update.sh.download
    say "Could not download update.sh; docker/README.md, \"Upgrading\", says how to get it."
  fi
fi

rm -rf "$signed"

# Only the bcrypt hash of the Automation owner's password is kept. n8n's own image makes it; the password goes in on
# standard input, never as an argument.
if [ -n "$automation_password" ]; then
  image=$(sed -n 's|^ *image: *\(docker\.n8n\.io/n8nio/n8n:[0-9.]*\(@sha256:[0-9a-f]*\)\{0,1\}\) *$|\1|p' compose.yml)
  [ -n "$image" ] || fail "compose.yml names no n8n image."
  hash=$(printf '%s' "$automation_password" | docker run --rm -i --entrypoint node "$image" -e "const b=require('/usr/local/lib/node_modules/n8n/node_modules/bcryptjs');let s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>process.stdout.write(b.hashSync(s,10)))") || fail "Could not prepare the Automation owner account."
  {
    say "ZIFFR_AUTOMATION_OWNER_EMAIL='${automation_email}'"
    say "ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH='${hash}'"
  } >> .env
fi

say "Starting Ziffr (the first start downloads the images)…"
docker compose up -d --wait || {
  docker compose logs --tail 40 init migrate app >&2 || true
  if grep -q '^COMPOSE_PROFILES=.*tunnel' .env; then docker compose logs --tail 10 tunnel >&2 || true; fi
  fail "Ziffr did not start; the lines above say why. Fix it and run docker compose up -d in $(pwd)."
}

# The tunnel's address is your ngrok account's dev domain, known once ngrok is connected: kept in the settings, so that
# Automation and Ziffr show webhook addresses that work from outside.
if grep -q '^COMPOSE_PROFILES=.*tunnel' .env && ! grep -q '^NGROK_DOMAIN=.' .env; then
  found=$(docker compose exec -T tunnel wget -qO- http://127.0.0.1:4040/api/tunnels 2> /dev/null | sed -n 's|.*"public_url":"https://\([A-Za-z0-9.-]*\)".*|\1|p' || true)
  if [ -n "$found" ]; then
    printf '\nNGROK_DOMAIN=%s\n' "$found" >> .env
    docker compose up -d --wait || fail "Ziffr did not start again with the tunnel's address. Run docker compose up -d in $(pwd)."
  else
    say "The tunnel's address could not be read. See \"A tunnel with ngrok\" in docker/README.md."
  fi
fi

# Puts Ziffr's ready-made automations into Automation: switched off, with this Ziffr's address filled in. One that is
# there already is left as it is, so your changes stay; a later release only adds what is new (dev-stack.mjs, "flows").
load_flows() {
  jobs=$(docker compose exec -T app cat /app/docker/dev-stack.mjs < /dev/null) &&
    address=$(docker compose exec -T app sh -c '. /keys/app.env; printf %s "$ZIFFR_AUTOMATION_ZIFFR_URL"' < /dev/null) &&
    docker compose exec -T app tar -C /app/docker/flows -cf - . < /dev/null |
    docker compose exec -T automation sh -c 'rm -rf /tmp/ziffr-flows && mkdir /tmp/ziffr-flows && tar -xf - -C /tmp/ziffr-flows' &&
    docker compose exec -T automation sh -c '. /ziffr/automation.env && exec node -e "$@"' sh "$jobs" flows /tmp/ziffr-flows ziffr "" "$address" < /dev/null
}
# The developer stack loads them itself, in a step of its own.
if [ -z "${ZIFFR_DEV_STACK:-}" ] && grep -q '^COMPOSE_PROFILES=.*automation' .env; then
  say ""
  say "$(load_flows 2> /dev/null || echo "The ready-made automations could not be loaded. sh update.sh tries again.")"
fi

# The address init worked out, as the app sees it.
url=$(docker compose exec -T app sh -c '. /keys/app.env; printf %s "$ZIFFR_SITE_URL"' 2> /dev/null || true)
say ""
say "Ziffr is running at ${url:-http://localhost}."
# dev-stack.sh gives its own steps, in one order.
[ -n "${ZIFFR_DEV_STACK:-}" ] || say "Sign in with your email address; the first workspace you create is yours."
if [ -z "${ZIFFR_DEV_STACK:-}" ] && ! grep -q '^ZIFFR_SMTP_URL=.' .env; then
  # Asked of Compose: ZIFFR_MAIL_PORT may come from the settings file or from the shell.
  mail=$(docker compose port mail 8025 2> /dev/null || true)
  mail=${mail##*:}
  say "No mail server is set: sign-in links land in Mailpit, at http://localhost:${mail:-8025} on this machine."
fi
if [ -n "${ZIFFR_DEV_STACK:-}" ]; then
  # dev-stack.sh gives the addresses and what is left; n8n's licence is still said.
  say "Automation runs on n8n, under n8n's own licence."
elif grep -q '^COMPOSE_PROFILES=.*automation' .env; then
  flows=$(docker compose exec -T app sh -c '. /keys/app.env; printf %s "$ZIFFR_AUTOMATION_URL"' 2> /dev/null || true)
  say ""
  say "Automation (it runs on n8n, under n8n's licence) is at ${flows:-http://localhost:5678}."
  hooks=$(docker compose exec -T app sh -c '. /keys/app.env; printf %s "$ZIFFR_AUTOMATION_WEBHOOK_URL"' 2> /dev/null || true)
  if [ -n "$hooks" ]; then
    say "A source system that reports changes calls ${hooks}/webhook/... (the path is in the template)."
  else
    say "Its webhooks have no public address yet. See \"Reaching the webhooks\" in docker/README.md."
  fi
  if grep -q '^ZIFFR_AUTOMATION_OWNER_EMAIL=.' .env; then
    say "First step: sign in there with the owner's email address and password."
  else
    say "First step: open it on this machine (from elsewhere over an SSH tunnel) and create the owner account."
  fi
  say ""
  say "To let your assistant build automations (optional), after that first step:"
  say "  1. In Automation, open Settings, then n8n API, and create a key with an end date (for example 30 days)."
  say "  2. Put the key only into your assistant's settings on your own computer: never into a chat, a repository or Ziffr."
  say "  3. Know what you give away: the key is full control of this n8n, its stored sign-ins included in what it can run."
  say "     Delete it on the same page to take it back."
  grep -q '^ZIFFR_AUTOMATION_MCP=on' .env || say "  n8n's MCP server is off: add ZIFFR_AUTOMATION_MCP=on to .env and run docker compose up -d."
  say "  How to connect it, and what it can then do: docker/README.md, \"Let your assistant build automations\"."
fi
docs="Upgrades and backups: https://github.com/ziffr/ziffr/blob/v${ZIFFR_VERSION}/docker/README.md"
if [ -n "${ZIFFR_DEV_STACK:-}" ]; then say "$docs"; else say "Settings: $(pwd)/.env. $docs"; fi

# The newest released Ziffr as "1.2.3", or nothing when it cannot be asked. One request to GitHub, nothing sent with it.
latest_release() {
  { curl -s -I -m 3 -o /dev/null -w '%{redirect_url}' https://github.com/ziffr/ziffr/releases/latest 2> /dev/null || true; } \
    | sed -n 's|^https://github\.com/ziffr/ziffr/releases/tag/v\([0-9]\{1,4\}\.[0-9]\{1,4\}\.[0-9]\{1,4\}\)$|\1|p'
}
# True when release $1 is newer than release $2.
newer() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)" = "$1" ]; }
# Says when there is a newer Ziffr than this installer brings. Silent offline, with ZIFFR_UPDATE_CHECK=false, and in a
# developer stack, whose own script says it.
if [ "$ZIFFR_VERSION" != 0.0.0-dev ] && [ -z "${ZIFFR_DEV_STACK:-}" ] && ! grep -qE '^ZIFFR_UPDATE_CHECK=.?false' .env; then
  latest=$(latest_release)
  if [ -n "$latest" ] && newer "$latest" "$ZIFFR_VERSION"; then
    say ""
    say "Ziffr $latest is available (you have $ZIFFR_VERSION). To update, run here: sh update.sh"
  fi
fi
