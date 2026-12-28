#!/bin/sh
# One command for a developer's own stack (ticket #3821, docker/README.md "A developer stack"): Ziffr, Automation (it runs
# on n8n) with its MCP server, and a mail inbox, on this machine only. It asks for an email address and an Automation
# password, installs with install.sh, and, only after a yes, creates an n8n API key for the stack helper. Ziffr's
# ready-made automations are loaded into Automation on every start, switched off; one that is there already is left alone.
#
#   sh dev-stack.sh                                    install, or start again, on this machine only
#   sh dev-stack.sh ziffr.example.com n8n.example.com  the same on a server of your own, with https
#   sh dev-stack.sh finish                             after you have signed in: the Workspace id for the stack helper
#   sh dev-stack.sh flows FOLDER...                    load the flows (*.json) of folders of your own, the same way
#
# The password is never stored: only its bcrypt hash goes into the settings file (ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH).
# The key goes into the stack helper's own settings file (mode 600, outside any repository) and nowhere else.
# Without a terminal: ZIFFR_AUTOMATION_OWNER_EMAIL, ZIFFR_AUTOMATION_OWNER_PASSWORD, ZIFFR_DEV_API_KEY=yes,
# ZIFFR_DEV_API_KEY_DAYS (30, 90, 365 or never; 90 if not given),
# ZIFFR_DEV_ASSISTANT=yes, ZIFFR_DIR, ZIFFR_IMAGE, ZIFFR_HTTP_PORT and the other ports of docker/README.md; on a server
# also ZIFFR_SMTP_URL and ZIFFR_MAIL_FROM. ZIFFR_AUTOMATION_PUBLIC (all, hooks or none) is kept in the settings file.
set -eu

# The release writes its version here in the copy it attaches (scripts/release-files.mjs); on main it is a placeholder.
ZIFFR_VERSION=0.0.0-dev
RELEASE_URL="https://github.com/ziffr/ziffr/releases/download/v${ZIFFR_VERSION}"
here=$(cd "$(dirname "$0")" 2> /dev/null && pwd || pwd)
# Neighbouring files are used only in a source checkout: a released copy always fetches the files of its own version,
# not whatever happens to lie beside it (a download folder).
source_checkout=""
[ "$ZIFFR_VERSION" != 0.0.0-dev ] || source_checkout=1

say() { printf '%s\n' "$*"; }
fail() { printf 'Ziffr developer stack: %s\n' "$*" >&2; exit 1; }
interactive() { [ -z "${ZIFFR_NONINTERACTIVE:-}" ] && { : < /dev/tty; } 2> /dev/null; }
ask() { # question default -> answer
  if interactive; then
    printf '%s' "$1" > /dev/tty
    IFS= read -r answer < /dev/tty || answer=""
    [ -n "$answer" ] || answer="$2"
  else answer="$2"; fi
  printf '%s' "$answer"
}
ask_secret() { # question default -> answer, not shown while typed
  if interactive; then
    printf '%s: ' "$1" > /dev/tty
    trap 'stty echo < /dev/tty' EXIT INT TERM
    stty -echo < /dev/tty
    IFS= read -r answer < /dev/tty || answer=""
    stty echo < /dev/tty
    trap - EXIT INT TERM
    printf '\n' > /dev/tty
  else answer="$2"; fi
  printf '%s' "$answer"
}
dc() { (cd "$dir" && docker compose "$@"); }
setting() { sed -n "s/^$1='\{0,1\}\([^']*\)'\{0,1\}\$/\1/p" "$dir/.env" | head -n 1; }

usage="Use: sh dev-stack.sh [start|finish|flows FOLDER...|ziffr.example.com n8n.example.com]"
host_name() {
  case "$1" in
    *[!a-z0-9.-]* | .* | *. | -* | *- | *..*) return 1 ;;
    *.*) return 0 ;;
    *) return 1 ;;
  esac
}
command=start
domain=""
automation_domain=""
case "${1:-start}" in
  start) ;;
  finish) command=finish ;;
  flows)
    command=flows
    shift
    [ $# -gt 0 ] || fail "$usage"
    for folder in "$@"; do [ -d "$folder" ] || fail "$folder is not a folder."; done
    ;;
  *.*)
    domain=$1
    automation_domain=${2:-}
    [ $# -eq 2 ] && host_name "$domain" && host_name "$automation_domain" && [ "$domain" != "$automation_domain" ] \
      || fail "Give two host names, without https://, such as: sh dev-stack.sh ziffr.example.com n8n.example.com"
    ;;
  *) fail "$usage" ;;
esac
exposed=${ZIFFR_AUTOMATION_PUBLIC:-}
case "$exposed" in "" | all | hooks | none) ;; *) fail "ZIFFR_AUTOMATION_PUBLIC must be all, hooks or none." ;; esac
case "${ZIFFR_DEV_API_KEY_DAYS:-90}" in 30 | 90 | 365 | never) ;; *) fail "ZIFFR_DEV_API_KEY_DAYS must be 30, 90, 365 or never." ;; esac
command -v docker > /dev/null 2>&1 || fail "Docker is needed: https://docs.docker.com/get-docker/"
docker info > /dev/null 2>&1 || fail "Docker is not running. Start it, then run this again."
command -v curl > /dev/null 2>&1 || fail "curl is needed."

dir=${ZIFFR_DIR:-$HOME/ziffr-dev}
mkdir -p "$dir"
dir=$(cd "$dir" && pwd)
helper_home=${ZIFFR_STACK_HELPER_HOME:-$HOME/.ziffr-stack-helper}
settings="$helper_home/settings.json"
work="$dir/automations"
target=dev
email=${ZIFFR_AUTOMATION_OWNER_EMAIL:-}
given_password=${ZIFFR_AUTOMATION_OWNER_PASSWORD:-}
# A password in this shell's environment must not reach the installer or any container.
unset ZIFFR_AUTOMATION_OWNER_PASSWORD
password=""

# The first port from $1 upwards that nothing listens on (curl ends with 7 when a connection is refused).
free_port() {
  port=$1
  while [ "$port" -lt $(($1 + 50)) ]; do
    status=0
    curl -s -m 1 -o /dev/null "http://127.0.0.1:$port" || status=$?
    [ "$status" != 7 ] || { printf '%s' "$port"; return; }
    port=$((port + 1))
  done
  printf '%s' "$1"
}
# A tar of the folder's own *.json files: regular ones at its top only, so a link never carries another file along.
pack_flows() (
  cd "$1" || exit 1
  set --
  for f in *.json; do
    if [ -f "$f" ] && [ ! -L "$f" ]; then set -- "$@" "./$f"; fi
  done
  [ $# -gt 0 ] || { say "No flows (*.json files) in this folder." >&2; exit 1; }
  COPYFILE_DISABLE=1 tar -cf - "$@"
)
# Loads the flows of folder $2 on this machine (empty: Ziffr's own, out of the app image) into Automation; $1 starts the
# id of a flow that brings none. Flows already there are left alone (the "flows" job of dev-stack.mjs).
load_flows() {
  origin=""
  [ -z "$2" ] || origin=$(cd "$2" && pwd -P) || return 1
  { if [ -n "$2" ]; then pack_flows "$2"; else dc exec -T app tar -C /app/docker/flows -cf - . < /dev/null; fi; } \
    | dc exec -T automation sh -c 'rm -rf /tmp/ziffr-flows && mkdir /tmp/ziffr-flows && tar -xf - -C /tmp/ziffr-flows' || return 1
  dc exec -T automation sh -c '. /ziffr/automation.env && exec node -e "$@"' sh "$jobs" flows /tmp/ziffr-flows "$1" "$origin" < /dev/null
}

# The saved key of this stack's own target, nothing when that target is absent or for another n8n. The settings file is
# read in the app container: it holds other n8n's keys too, so it never enters Automation's.
own_key() { [ -f "$settings" ] && dc exec -T app node -e "$jobs" own "$target" "$n8n" < "$settings" 2> /dev/null; }
has_key() { [ -n "$(own_key)" ]; }

# Whether n8n turns the saved key away: it has ended, or somebody deleted it. Only that one key goes to Automation.
key_dead() { [ "$(own_key | dc exec -T automation node -e "$jobs" check http://127.0.0.1:5678 2> /dev/null)" = dead ]; }

# How long a new key works. Asked at a terminal; else ZIFFR_DEV_API_KEY_DAYS.
key_days=${ZIFFR_DEV_API_KEY_DAYS:-90}
# A server's key works from anywhere, so there it always ends.
choose_days() {
  if ! interactive; then
    [ -z "$domain" ] || [ "$key_days" != never ] || fail "On a server the key needs an end date: set ZIFFR_DEV_API_KEY_DAYS to 30, 90 or 365."
    return 0
  fi
  choices="1) 30 days  2) 90 days (press Enter)  3) 1 year"
  numbers="1, 2 or 3"
  if [ -z "$domain" ]; then choices="$choices  4) until you delete it"; numbers="1, 2, 3 or 4"; fi
  while :; do
    reply=$(ask "How long should the key work? $choices: " 2)
    [ -z "$domain" ] || [ "$reply" != 4 ] || reply=""
    case "$reply" in
      1) key_days=30 ;; 2) key_days=90 ;; 3) key_days=365 ;; 4) key_days=never ;;
      *) say "Type $numbers." >&2; continue ;;
    esac
    return 0
  done
}

# The yes that creates a key. At a terminal only a typed yes counts, so that Enter always skips.
consent() {
  {
    say "Let your assistant work with n8n?"
    say "It needs a key to build and change flows for you."
    say "With this key anyone who has it can change or delete any flow and use the logins saved in n8n. You can delete it any time in n8n, under Settings, n8n API."
    say "The key is kept in $settings, a file only you can read."
    [ -z "$domain" ] || say "This server has a domain, so the key also works over the internet."
  } >&2
  if interactive; then reply=$(ask "Type yes to create it, or press Enter to skip: " no)
  else reply=${ZIFFR_DEV_API_KEY:-no}; fi
  [ "$reply" = yes ] || return 1
  choose_days
}
password_fault() { # password -> what is wrong with it, nothing when it is fine
  if [ "$(printf '%s' "$1" | wc -m | tr -d ' ')" -lt 12 ]; then printf 'The password needs 12 characters or more.'
  else
    case "$1" in
      *[0-9]*) case "$1" in *[A-Z]*) ;; *) printf 'The password needs a capital letter.' ;; esac ;;
      *) printf 'The password needs a number.' ;;
    esac
  fi
}
# At a terminal it is typed twice and asked again until it fits; five tries, so that a closed input cannot loop forever.
ask_password() {
  tries=0
  while :; do
    password=$(ask_secret "Choose a password for n8n (12 characters or more, with a number and a capital letter)" "$given_password")
    problem=$(password_fault "$password")
    if [ -z "$problem" ]; then
      interactive || return 0
      [ "$(ask_secret "Type it once more" "")" != "$password" ] || return 0
      problem="Those two did not match."
    fi
    interactive || fail "$problem"
    tries=$((tries + 1))
    [ "$tries" -lt 5 ] || fail "$problem"
    say "$problem Try again." >&2
  done
}

make_key=""
asked=""
if [ -n "$domain" ] && [ -f "$dir/.env" ]; then
  [ "$(setting ZIFFR_DOMAIN)" = "$domain" ] && [ "$(setting ZIFFR_AUTOMATION_DOMAIN)" = "$automation_domain" ] \
    || fail "$dir is already set up for another place. Use another folder with ZIFFR_DIR."
fi
if [ "$command" = start ] && [ ! -f "$dir/.env" ]; then
  project=${COMPOSE_PROJECT_NAME:-ziffr-dev}
  if docker volume inspect "${project}_db" > /dev/null 2>&1 || docker volume inspect "${project}_automation-data" > /dev/null 2>&1; then
    fail "Docker still has data of an earlier '$project', but its settings are not in $dir. Run this with its folder (ZIFFR_DIR=...), or start a separate one (COMPOSE_PROJECT_NAME=another-name)."
  fi
  organisation=${ZIFFR_ORGANISATION_NAME:-Developer stack}
  case "$organisation" in *\'*) fail "The organisation's name cannot contain a single quote." ;; esac
  email=$(ask "Your email address, to sign in to Ziffr and n8n: " "$email")
  case "$email" in
    *\'* | *\"* | *\\* | *[[:space:]]*) fail "That is not an email address." ;;
    ?*@?*) ;;
    *) fail "That is not an email address." ;;
  esac
  ask_password
  asked=1
  if consent; then make_key=1; fi

  smtp=""
  from=""
  if [ -n "$domain" ]; then
    say "Ziffr needs a mail server to email sign-in links. Without one they stay on this server, where only you can read them."
    smtp=$(ask_secret "Your mail server, like smtps://user:password@host:465 (press Enter to add it later)" "${ZIFFR_SMTP_URL:-}")
    [ -z "$smtp" ] || from=$(ask "Who the emails come from (press Enter for Ziffr <ziffr@$domain>): " "${ZIFFR_MAIL_FROM:-Ziffr <ziffr@$domain>}")
    case "$smtp$from" in *\'*) fail "The mail settings cannot contain a single quote." ;; esac
  else
    http_port=${ZIFFR_HTTP_PORT:-$(free_port 8180)}
    https_port=${ZIFFR_HTTPS_PORT:-$(free_port 8543)}
    mail_port=${ZIFFR_MAIL_PORT:-$(free_port 8125)}
    automation_port=${ZIFFR_AUTOMATION_PORT:-$(free_port 5778)}
    hooks_port=${ZIFFR_AUTOMATION_HOOKS_PORT:-$(free_port $((automation_port + 2)))}
  fi

  if [ -n "$source_checkout" ] && [ -f "$here/compose.yml" ] && [ -f "$here/install.sh" ]; then cp "$here/compose.yml" "$dir/compose.yml"
  else curl -fsSL "${ZIFFR_COMPOSE_URL:-$RELEASE_URL/compose.yml}" -o "$dir/compose.yml" || fail "Could not download the setup files. Check your connection and run this again."; fi
  image=$(sed -n 's|^ *image: *\(docker\.n8n\.io/n8nio/n8n:[0-9.]*\) *$|\1|p' "$dir/compose.yml")
  [ -n "$image" ] || fail "compose.yml names no n8n image."
  hash=$(printf '%s' "$password" | docker run --rm -i --entrypoint node "$image" -e "const b=require('/usr/local/lib/node_modules/n8n/node_modules/bcryptjs');let s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>process.stdout.write(b.hashSync(s,10)))") || fail "Could not set up your n8n account."
  # The redirect is inside the subshell: the file holds the password hash and must not be readable even for a moment.
  (
    umask 077
    {
    say "# A developer stack (docker/README.md, \"A developer stack\")."
    say "COMPOSE_PROJECT_NAME=$project"
    if [ -n "$domain" ]; then
      say "ZIFFR_DOMAIN=$domain"
      say "ZIFFR_AUTOMATION_DOMAIN=$automation_domain"
      [ -z "${ZIFFR_HTTP_PORT:-}" ] || say "ZIFFR_HTTP_PORT=$ZIFFR_HTTP_PORT"
      [ -z "${ZIFFR_HTTPS_PORT:-}" ] || say "ZIFFR_HTTPS_PORT=$ZIFFR_HTTPS_PORT"
      [ -z "${ZIFFR_MAIL_PORT:-}" ] || say "ZIFFR_MAIL_PORT=$ZIFFR_MAIL_PORT"
      say "ZIFFR_AUTOMATION_PORT=${ZIFFR_AUTOMATION_PORT:-5678}"
      [ -z "${ZIFFR_AUTOMATION_HOOKS_PORT:-}" ] || say "ZIFFR_AUTOMATION_HOOKS_PORT=$ZIFFR_AUTOMATION_HOOKS_PORT"
      [ -z "$smtp" ] || say "ZIFFR_SMTP_URL='$smtp'"
      [ -z "$from" ] || say "ZIFFR_MAIL_FROM='$from'"
    else
      say "ZIFFR_HTTP_PORT=$http_port"
      say "ZIFFR_HTTPS_PORT=$https_port"
      say "ZIFFR_MAIL_PORT=$mail_port"
      say "ZIFFR_AUTOMATION_PORT=$automation_port"
      say "ZIFFR_AUTOMATION_HOOKS_PORT=$hooks_port"
    fi
    [ -z "${ZIFFR_IMAGE:-}" ] || say "ZIFFR_IMAGE=${ZIFFR_IMAGE}"
    say "ZIFFR_ORGANISATION_NAME='$organisation'"
    say "COMPOSE_PROFILES=automation"
    say "ZIFFR_AUTOMATION_MCP=on"
    say "ZIFFR_REMOTE_MCP=1"
    say "ZIFFR_AUTOMATION_OWNER_EMAIL='${email}'"
    say "ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH='${hash}'"
    } > "$dir/.env"
  )
  # Without a domain: this machine only, not the whole network.
  [ -n "$domain" ] || cat > "$dir/compose.override.yml" << 'YAML'
services:
  proxy:
    ports: !override
      - "127.0.0.1:${ZIFFR_HTTP_PORT:-80}:80"
      - "127.0.0.1:${ZIFFR_HTTPS_PORT:-443}:443"
YAML
fi
[ -f "$dir/.env" ] || fail "Nothing is set up yet. Run: sh dev-stack.sh"
[ -n "$(setting ZIFFR_AUTOMATION_OWNER_EMAIL)" ] || fail "$dir holds a different Ziffr setup. Use another folder with ZIFFR_DIR."
email=$(setting ZIFFR_AUTOMATION_OWNER_EMAIL)
# Given in this shell: kept, or the next start would open again what was closed.
if [ "$command" = start ] && [ -n "$exposed" ]; then
  (umask 077; { grep -v '^ZIFFR_AUTOMATION_PUBLIC=' "$dir/.env" || true; say "ZIFFR_AUTOMATION_PUBLIC=$exposed"; } > "$dir/.env.new") && mv -f "$dir/.env.new" "$dir/.env"
fi
# On every start: the folder and the settings file are the owner's alone, whatever was done to them since.
chmod 700 "$dir"
chmod 600 "$dir/.env"
# The settings file decides, not what this shell happens to have.
unset ZIFFR_HTTP_PORT ZIFFR_HTTPS_PORT ZIFFR_MAIL_PORT ZIFFR_AUTOMATION_PORT ZIFFR_AUTOMATION_HOOKS_PORT ZIFFR_AUTOMATION_PUBLIC ZIFFR_AUTOMATION_OWNER ZIFFR_AUTOMATION_EDITOR_URL ZIFFR_AUTOMATION_WEBHOOK_URL COMPOSE_PROJECT_NAME COMPOSE_PROFILES ZIFFR_DOMAIN ZIFFR_AUTOMATION_DOMAIN ZIFFR_SMTP_URL ZIFFR_MAIL_FROM ZIFFR_ORGANISATION_NAME ZIFFR_IMAGE ZIFFR_REMOTE_MCP ZIFFR_AUTOMATION_MCP ZIFFR_AUTOMATION_OWNER_EMAIL ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH
# n8n is this machine's way to Automation (the stack helper's); n8n_public is the one people and assistants use.
n8n="http://localhost:$(setting ZIFFR_AUTOMATION_PORT)"
domain=$(setting ZIFFR_DOMAIN)
if [ -n "$domain" ]; then
  port=$(setting ZIFFR_HTTPS_PORT)
  suffix=""
  [ -z "$port" ] || [ "$port" = 443 ] || suffix=":$port"
  url="https://$domain$suffix"
  n8n_public="https://$(setting ZIFFR_AUTOMATION_DOMAIN)$suffix"
else
  url="http://localhost:$(setting ZIFFR_HTTP_PORT)"
  n8n_public=$n8n
fi

if [ "$command" = start ]; then
  installer="$here/install.sh"
  if [ -z "$source_checkout" ] || [ ! -f "$installer" ]; then
    installer="$dir/install.sh"
    curl -fsSL "$RELEASE_URL/install.sh" -o "$installer" || fail "Could not download the setup files. Check your connection and run this again."
  fi
  compose_url=${ZIFFR_COMPOSE_URL:-}
  [ -n "$compose_url" ] || [ "$installer" != "$here/install.sh" ] || [ ! -f "$here/compose.yml" ] || compose_url="file://$here/compose.yml"
  ZIFFR_NONINTERACTIVE=1 ZIFFR_DEV_STACK=1 ZIFFR_DIR="$dir" ZIFFR_COMPOSE_URL="${compose_url:-$RELEASE_URL/compose.yml}" sh "$installer"
fi

# The jobs of dev-stack.mjs, read once: `docker compose exec` would otherwise swallow the input meant for the job.
jobs=$(dc exec -T app cat /app/docker/dev-stack.mjs < /dev/null) || fail "Ziffr is not running, or it is older than this script."

if [ "$command" = flows ]; then
  for folder in "$@"; do load_flows local "$folder" || fail "The flows of $folder could not be loaded."; done
  exit 0
fi
if [ "$command" = start ]; then
  load_flows ziffr "" || say "Ziffr's ready-made flows could not be loaded. Run this again to retry."
fi

# The stack helper's settings with $1 (a new key or empty) and $2 (the Workspace id or empty), on standard output.
merged() {
  old=""
  [ ! -f "$settings" ] || old=$(cat "$settings") || return 1
  printf '%s\n%s' "$1" "$old" | dc exec -T app node -e "$jobs" merge "$target" "$n8n" "$url" "$2" "$work"
}
# Whether write_settings would work: asked before a key is made that would then have nowhere to go.
can_write() {
  mkdir -p "$helper_home" "$work" && chmod 700 "$helper_home" && [ ! -d "$settings" ] && merged check "" > /dev/null \
    && (umask 077; : > "$settings.new") && rm -f "$settings.new"
}
write_settings() {
  mkdir -p "$helper_home" "$work" && chmod 700 "$helper_home" || return 1
  new=$(merged "$1" "$2") || return 1
  (umask 077; printf '%s\n' "$new" > "$settings.new") && mv -f "$settings.new" "$settings" && chmod 600 "$settings"
}

by_hand() { say "You can make one yourself in n8n: $n8n_public, Settings, n8n API. Then put it into $settings"; }
expired=""
if has_key && key_dead; then expired=1; say "Your assistant's n8n key has ended or was deleted."; fi
if [ -n "$expired" ] || ! has_key; then
  # Asked again on a later run: the password chosen at install is typed once, to sign in to n8n.
  if [ -z "$asked" ] && consent; then password=$(ask_secret "Your n8n password" "$given_password"); make_key=1; fi
  if [ -n "$make_key" ]; then
    if ! can_write; then
      say "No key was made, because this file cannot be written: $settings"
    elif ! key=$(printf '%s' "$password" | dc exec -T automation node -e "$jobs" key http://127.0.0.1:5678 "$email" "$key_days"); then
      say "The key could not be made. To try again, run: sh dev-stack.sh finish"; by_hand
    elif write_settings "$key" ""; then
      say "Key created and saved in $settings. To delete it: n8n, Settings, n8n API."
      say "Delete any older key there whose name starts with \"Ziffr stack helper\". Keep the newest one."
    else
      say "The key was made but could not be saved. Delete it at $n8n_public, Settings, n8n API (its name starts with \"Ziffr stack helper\")."
    fi
    key=""
  else
    say "No key made. To be asked again, run: sh dev-stack.sh finish"
  fi
fi
password=""
given_password=""

# The stack helper, out of the image, so that nothing needs npm. It runs with this machine's Node, else in a container.
dc --progress quiet cp app:/app/docker/stack-helper.mjs "$dir/stack-helper.mjs" > /dev/null
image=$(dc images app --format json | sed -n 's/.*"Repository":"\([^"]*\)".*"Tag":"\([^"]*\)".*/\1:\2/p' | head -n 1)
cat > "$dir/stack-helper" << SH
#!/bin/sh
# The stack helper of this developer stack (packages/stack-helper/README.md). Written by dev-stack.sh.
export ZIFFR_STACK_HELPER_HOME="$helper_home"
if command -v node > /dev/null 2>&1 && node -e 'process.exit(process.versions.node.split(".")[0] >= 20 ? 0 : 1)'; then
  exec node "$dir/stack-helper.mjs" "\$@"
fi
# Without Node: in a container of the stack's image, with this machine's network to reach n8n on localhost.
mkdir -p "$work"
exec docker run --rm -i --network host -u "\$(id -u):\$(id -g)" -e ZIFFR_STACK_HELPER_HOME \\
  -v "$helper_home:$helper_home" -v "$work:$work" -v "$dir/stack-helper.mjs:/stack-helper.mjs:ro" \\
  --entrypoint node "${image:-ghcr.io/ziffr/ziffr:main}" /stack-helper.mjs "\$@"
SH
chmod 700 "$dir/stack-helper"

if [ "$command" = start ]; then
  mail_port=$(setting ZIFFR_MAIL_PORT)
  say ""
  say "First, open Ziffr and claim it:"
  say "  1. Open $url and sign in with $email. The emailed link works only in the browser where you entered the"
  say "     address; in any other, type the 6-digit code from the same email instead."
  [ -n "$(setting ZIFFR_SMTP_URL)" ] || say "     No mail server is set, so the email lands here: http://localhost:${mail_port:-8025}"
  say "  2. Open $url/installation and enter the setup code: cd $dir && docker compose logs app | grep 'setup code'"
  say "  3. Make your first Workspace."
  say ""
  if [ -n "$domain" ]; then
    say "This server is open to the internet. Before you connect an assistant, sign in to $n8n_public and open"
    say "Settings, Instance-level MCP. Set Allowed callback URLs to Only trusted URLs and add your assistant's"
    say "(Claude Code: http://localhost/callback). Until then n8n accepts any address. Only approve a request you started."
    say ""
  fi
  connect=no
  if command -v claude > /dev/null 2>&1; then
    say "Connect Claude Code to this Ziffr and n8n, for all your projects?"
    say "You sign in to each before it gets access there. A key you made above works without signing in."
    if interactive; then connect=$(ask "Type yes to connect, or press Enter to skip: " no)
    else connect=${ZIFFR_DEV_ASSISTANT:-no}; fi
  fi
  if [ "$connect" = yes ]; then
    claude mcp add --scope user --transport http ziffr-dev "$url/mcp" || say "Could not add ziffr-dev (it may be there already)."
    claude mcp add --scope user --transport http n8n-dev "$n8n_public/mcp-server/http" || say "Could not add n8n-dev (it may be there already)."
    claude mcp add --scope user ziffr-stack -- "$dir/stack-helper" mcp || say "Could not add ziffr-stack (it may be there already)."
    say "Next, in Claude Code type /mcp and sign in to ziffr-dev and n8n-dev."
  else
    say "To connect an assistant later, add this to its settings. It asks you to sign in to Ziffr and n8n."
    say "{\"mcpServers\":{\"ziffr-dev\":{\"type\":\"http\",\"url\":\"$url/mcp\"},\"n8n-dev\":{\"type\":\"http\",\"url\":\"$n8n_public/mcp-server/http\"},\"ziffr-stack\":{\"command\":\"$dir/stack-helper\",\"args\":[\"mcp\"]}}}"
  fi
  # Without a mail server the link lands in this machine's own inbox, which only whoever runs this can read.
  if [ -z "$(setting ZIFFR_SMTP_URL)" ] && interactive; then
    say ""
    say "Enter $email at $url. The sign-in link will show up here (press Ctrl-C to skip)."
    if link=$(dc exec -T app node -e "$jobs" link http://mail:8025 "$email" < /dev/null); then
      say "Sign-in link: $link"
    fi
  fi
fi

# The Workspace of the person who signed in with this address: a new stack has none until they made one.
workspace() {
  printf '%s\n' "select w.id from workspaces w join memberships m on m.workspace_id = w.id join profiles p on p.id = m.user_id join auth.users u on u.id = p.auth_user_id where lower(u.email) = lower(:'email') and w.practice_for is null and w.importing_at is null and w.closed_by_admin_at is null order by w.created_at limit 1;" \
    | dc exec -T db psql -U postgres -d postgres -X -q -t -A -v "email=$email" 2> /dev/null | tr -d '\r' | head -n 1
}
if has_key; then
  id=$(workspace || true)
  if [ -z "$id" ] && interactive; then
    say ""
    say "Make your first Workspace at $url. Waiting for it (to stop, press Ctrl-C and later run: sh dev-stack.sh finish)."
    tries=200
    while [ -z "$id" ] && [ "$tries" -gt 0 ]; do sleep 3; tries=$((tries - 1)); id=$(workspace || true); done
  fi
  if [ -n "$id" ] && write_settings "" "$id"; then say "Your Workspace is connected."
  else say "No Workspace yet. Once you have one, run: sh dev-stack.sh finish"; fi
fi

say ""
say "Ziffr           $url"
mail_port=$(setting ZIFFR_MAIL_PORT)
say "Mail inbox      http://localhost:${mail_port:-8025}"
say "n8n             $n8n_public"
say "Installation    $url/installation  (claim it first, if you have not)"
say "What is left    $url/installation/start"
