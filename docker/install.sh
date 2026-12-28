#!/bin/sh
# Ziffr's installer (spec 0015, docker/README.md): asks for a folder, the domain and the mail server, downloads
# Ziffr's compose.yml into the folder, writes .env next to it and starts Ziffr. It downloads nothing else and runs
# nothing else it downloads. Run it again in the same folder and it keeps the .env there.
#
#   curl -fsSL https://github.com/ziffr/ziffr/releases/latest/download/install.sh | sh
#
# Without a terminal to ask in (CI, a provisioning script), it takes ZIFFR_DIR, ZIFFR_DOMAIN, ZIFFR_SMTP_URL,
# ZIFFR_MAIL_FROM and ZIFFR_ORGANISATION_NAME (what the organisation is called) from the environment.
# ZIFFR_AUTOMATION=1 also runs Automation (it runs on n8n), with ZIFFR_AUTOMATION_DOMAIN and, for its owner account,
# ZIFFR_AUTOMATION_OWNER_EMAIL and ZIFFR_AUTOMATION_OWNER_PASSWORD.
set -eu

# The release writes its version here in the copy it attaches (scripts/release-files.mjs); on main it is a placeholder.
ZIFFR_VERSION=0.0.0-dev
COMPOSE_URL="${ZIFFR_COMPOSE_URL:-https://github.com/ziffr/ziffr/releases/download/v${ZIFFR_VERSION}/compose.yml}"

say() { printf '%s\n' "$*"; }
fail() { printf 'Ziffr installer: %s\n' "$*" >&2; exit 1; }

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
  say "Keeping the settings in $(pwd)/.env."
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
  case "$(ask "Also run Automation, to build flows that send values to Ziffr and receive its events? (y/N)" "${ZIFFR_AUTOMATION:-n}")" in
    y | Y | yes | 1) automation=1 ;;
  esac
  if [ -n "$automation" ]; then
    say "Automation runs on n8n, under n8n's own licence (the Sustainable Use License): you run it for your own organisation."
    if [ -n "$domain" ]; then
      automation_domain=$(ask "Name for Automation, also pointed at this machine" "${ZIFFR_AUTOMATION_DOMAIN:-automation.${domain}}")
      case "$automation_domain" in
        "$domain" | *[!A-Za-z0-9.-]*) fail "Give Automation a host name of its own, such as automation.example.com." ;;
      esac
      # The first visitor to a new n8n can claim it, so it is public only once its owner account exists.
      say "Its owner account is made now, so that nobody else can claim it. Leave the email empty to keep it private."
      automation_email=$(ask "Email address of the Automation owner" "${ZIFFR_AUTOMATION_OWNER_EMAIL:-}")
      if [ -n "$automation_email" ]; then
        case "$automation_email" in
          *\'* | *[[:space:]]*) fail "That is not an email address." ;;
          *@*) ;;
          *) fail "That is not an email address." ;;
        esac
        automation_password=$(ask_secret "Password for it, 12 characters or more" "${ZIFFR_AUTOMATION_OWNER_PASSWORD:-}")
        [ "$(printf '%s' "$automation_password" | wc -m | tr -d ' ')" -ge 12 ] || fail "The password needs 12 characters or more."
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
    [ -z "$automation" ] || say "COMPOSE_PROFILES=automation"
    # Only in a settings file the installer makes: an upgrade never switches n8n's MCP server on by itself.
    [ -z "$automation" ] || say "ZIFFR_AUTOMATION_MCP=on"
    [ -z "$automation_domain" ] || say "ZIFFR_AUTOMATION_DOMAIN=${automation_domain}"
    if [ -n "$smtp" ]; then
      say "ZIFFR_SMTP_URL='${smtp}'"
      say "ZIFFR_MAIL_FROM='${from}'"
    fi
  } > .env
  say "Wrote $(pwd)/.env."
fi

curl -fsSL "$COMPOSE_URL" -o compose.yml.download || fail "Could not download ${COMPOSE_URL}."
mv compose.yml.download compose.yml
say "Wrote $(pwd)/compose.yml."

# Only the bcrypt hash of the Automation owner's password is kept. n8n's own image makes it; the password goes in on
# standard input, never as an argument.
if [ -n "$automation_password" ]; then
  image=$(sed -n 's|^ *image: *\(docker\.n8n\.io/n8nio/n8n:[0-9.]*\) *$|\1|p' compose.yml)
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
  fail "Ziffr did not start; the lines above say why. Fix it and run docker compose up -d in $(pwd)."
}

# The address init worked out, as the app sees it.
url=$(docker compose exec -T app sh -c '. /keys/app.env; printf %s "$ZIFFR_SITE_URL"' 2> /dev/null || true)
say ""
say "Ziffr is running at ${url:-http://localhost}."
say "Sign in with your email address; the first workspace you create is yours."
if ! grep -q '^ZIFFR_SMTP_URL=.' .env; then
  # Asked of Compose: ZIFFR_MAIL_PORT may come from the settings file or from the shell.
  mail=$(docker compose port mail 8025 2> /dev/null || true)
  mail=${mail##*:}
  say "No mail server is set: sign-in links land in Mailpit, at http://localhost:${mail:-8025} on this machine."
fi
if grep -q '^COMPOSE_PROFILES=.*automation' .env; then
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
  # dev-stack.sh does these steps itself and says what is left.
  if [ -z "${ZIFFR_DEV_STACK:-}" ]; then
    say ""
    say "To let your assistant build automations (optional), after that first step:"
    say "  1. In Automation, open Settings, then n8n API, and create a key with an end date (for example 30 days)."
    say "  2. Put the key only into your assistant's settings on your own computer: never into a chat, a repository or Ziffr."
    say "  3. Know what you give away: the key is full control of this n8n, its stored sign-ins included in what it can run."
    say "     Delete it on the same page to take it back."
    grep -q '^ZIFFR_AUTOMATION_MCP=on' .env || say "  n8n's MCP server is off: add ZIFFR_AUTOMATION_MCP=on to .env and run docker compose up -d."
    say "  How to connect it, and what it can then do: docker/README.md, \"Let your assistant build automations\"."
  fi
fi
say "Settings: $(pwd)/.env. Upgrades and backups: https://github.com/ziffr/ziffr/blob/v${ZIFFR_VERSION}/docker/README.md"
