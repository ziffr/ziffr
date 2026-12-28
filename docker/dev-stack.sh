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
command -v docker > /dev/null 2>&1 || fail "Docker is needed: https://docs.docker.com/get-docker/"
docker info > /dev/null 2>&1 || fail "Docker does not answer. Start it first."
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

has_key() { [ -f "$settings" ] && grep -q "\"n8nUrl\": \"http://localhost:$(setting ZIFFR_AUTOMATION_PORT)\"" "$settings"; }

# The yes that creates a key, said in full before anything is made.
consent() {
  {
    say "The stack helper needs an n8n API key. That key is FULL CONTROL of your Automation: whoever holds it can read,"
    say "change and delete every workflow and use every sign-in stored there. It is made for this owner, ends after 30"
    say "days, and is written only to $settings (readable by you alone). Delete it any time in Automation:"
    say "Settings, n8n API."
  } >&2
  [ "$(ask "Create that key? Type yes: " "${ZIFFR_DEV_API_KEY:-no}")" = yes ]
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
    password=$(ask_secret "Password for Automation's owner (12 characters or more, with a number and a capital)" "$given_password")
    problem=$(password_fault "$password")
    if [ -z "$problem" ]; then
      interactive || return 0
      [ "$(ask_secret "The same password again" "")" != "$password" ] || return 0
      problem="The two passwords differ."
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
    || fail "$dir is already set up for another place. Choose another folder with ZIFFR_DIR, or change its settings file by hand."
fi
if [ "$command" = start ] && [ ! -f "$dir/.env" ]; then
  project=${COMPOSE_PROJECT_NAME:-ziffr-dev}
  if docker volume inspect "${project}_db" > /dev/null 2>&1 || docker volume inspect "${project}_automation-data" > /dev/null 2>&1; then
    fail "Docker already holds data of an earlier '$project' whose settings are not in $dir. Run this with that folder (ZIFFR_DIR), or name this one otherwise with COMPOSE_PROJECT_NAME."
  fi
  organisation=${ZIFFR_ORGANISATION_NAME:-Developer stack}
  case "$organisation" in *\'*) fail "The organisation's name cannot contain a single quote." ;; esac
  email=$(ask "Your email address (for Ziffr and Automation): " "$email")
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
    say "A server needs a mail server, or nobody but you (on this machine) can receive a sign-in link."
    smtp=$(ask_secret "Mail server, as smtps://user:password@host:465 (empty to add later)" "${ZIFFR_SMTP_URL:-}")
    [ -z "$smtp" ] || from=$(ask "Sender, as Ziffr <ziffr@example.com>: " "${ZIFFR_MAIL_FROM:-Ziffr <ziffr@$domain>}")
    case "$smtp$from" in *\'*) fail "The mail settings cannot contain a single quote." ;; esac
  else
    http_port=${ZIFFR_HTTP_PORT:-$(free_port 8180)}
    https_port=${ZIFFR_HTTPS_PORT:-$(free_port 8543)}
    mail_port=${ZIFFR_MAIL_PORT:-$(free_port 8125)}
    automation_port=${ZIFFR_AUTOMATION_PORT:-$(free_port 5778)}
    hooks_port=${ZIFFR_AUTOMATION_HOOKS_PORT:-$(free_port $((automation_port + 2)))}
  fi

  if [ -n "$source_checkout" ] && [ -f "$here/compose.yml" ] && [ -f "$here/install.sh" ]; then cp "$here/compose.yml" "$dir/compose.yml"
  else curl -fsSL "${ZIFFR_COMPOSE_URL:-$RELEASE_URL/compose.yml}" -o "$dir/compose.yml" || fail "Could not download compose.yml."; fi
  image=$(sed -n 's|^ *image: *\(docker\.n8n\.io/n8nio/n8n:[0-9.]*\) *$|\1|p' "$dir/compose.yml")
  [ -n "$image" ] || fail "compose.yml names no n8n image."
  hash=$(printf '%s' "$password" | docker run --rm -i --entrypoint node "$image" -e "const b=require('/usr/local/lib/node_modules/n8n/node_modules/bcryptjs');let s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>process.stdout.write(b.hashSync(s,10)))") || fail "Could not prepare the Automation owner account."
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
[ -f "$dir/.env" ] || fail "No developer stack in $dir yet: run sh dev-stack.sh"
[ -n "$(setting ZIFFR_AUTOMATION_OWNER_EMAIL)" ] || fail "$dir holds another kind of installation. Choose another folder with ZIFFR_DIR."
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
    curl -fsSL "$RELEASE_URL/install.sh" -o "$installer" || fail "Could not download install.sh."
  fi
  compose_url=${ZIFFR_COMPOSE_URL:-}
  [ -n "$compose_url" ] || [ "$installer" != "$here/install.sh" ] || [ ! -f "$here/compose.yml" ] || compose_url="file://$here/compose.yml"
  ZIFFR_NONINTERACTIVE=1 ZIFFR_DEV_STACK=1 ZIFFR_DIR="$dir" ZIFFR_COMPOSE_URL="${compose_url:-$RELEASE_URL/compose.yml}" sh "$installer"
fi

# The jobs of dev-stack.mjs, read once: `docker compose exec` would otherwise swallow the input meant for the job.
jobs=$(dc exec -T app cat /app/docker/dev-stack.mjs < /dev/null) || fail "The stack does not run, or its image is too old for this script."

if [ "$command" = flows ]; then
  for folder in "$@"; do load_flows local "$folder" || fail "The flows of $folder could not be loaded."; done
  exit 0
fi
if [ "$command" = start ]; then
  load_flows ziffr "" || say "Ziffr's ready-made automations could not be loaded (see above); running this again tries once more."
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

by_hand() {
  say "Make the key yourself: $n8n_public, Settings, n8n API, Create API key (with an end date; it is full control)."
  say "Put it into $settings, as docker/README.md, \"A developer stack\", shows."
}
if ! has_key; then
  if [ -z "$asked" ] && consent; then ask_password; make_key=1; fi
  if [ -n "$make_key" ]; then
    if ! can_write; then
      say "No key was made: the stack helper's settings in $settings cannot be written (see above)."; by_hand
    elif ! key=$(printf '%s' "$password" | dc exec -T automation node -e "$jobs" key http://127.0.0.1:5678 "$email"); then
      say "The key could not be made."; by_hand
    elif write_settings "$key" ""; then
      say "Wrote the n8n API key and the stack helper's settings to $settings."
    else
      say "The key was made, but $settings could not be written. The key still exists in Automation and nothing here holds it:"
      say "delete it at $n8n_public, Settings, n8n API (its name starts with \"Ziffr stack helper\")."
    fi
    key=""
  else
    by_hand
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
    say "This server is public. Before you connect an assistant: sign in to $n8n_public, Settings, Instance-level MCP,"
    say "set Allowed callback URLs to Only trusted URLs and list your assistant's (for Claude Code:"
    say "http://localhost/callback). Until you do, n8n allows every address. Never approve a request you did not start."
    say ""
  fi
  if command -v claude > /dev/null 2>&1 && [ "$(ask "Add Ziffr, Automation and the stack helper to Claude Code (user scope)? Type yes: " "${ZIFFR_DEV_ASSISTANT:-no}")" = yes ]; then
    claude mcp add --scope user --transport http ziffr-dev "$url/mcp" || say "ziffr-dev was not added (there may be one already)."
    claude mcp add --scope user --transport http n8n-dev "$n8n_public/mcp-server/http" || say "n8n-dev was not added."
    claude mcp add --scope user ziffr-stack -- "$dir/stack-helper" mcp || say "ziffr-stack was not added."
    say "In Claude Code type /mcp and authenticate ziffr-dev and n8n-dev: that consent is yours."
  else
    say "For your assistant: two remote (HTTP) MCP servers and one local (stdio) server."
    say "{\"mcpServers\":{\"ziffr-dev\":{\"type\":\"http\",\"url\":\"$url/mcp\"},\"n8n-dev\":{\"type\":\"http\",\"url\":\"$n8n_public/mcp-server/http\"},\"ziffr-stack\":{\"command\":\"$dir/stack-helper\",\"args\":[\"mcp\"]}}}"
    say "Ziffr and n8n-dev each ask you to authenticate the first time."
  fi
  # Without a mail server the link lands in this machine's own inbox, which only whoever runs this can read.
  if [ -z "$(setting ZIFFR_SMTP_URL)" ] && interactive; then
    say ""
    say "Enter $email at $url, then wait here for the sign-in link (Ctrl-C to skip)."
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
    say "Make your first Workspace in $url; the script waits for it (Ctrl-C: run sh dev-stack.sh finish later)."
    tries=200
    while [ -z "$id" ] && [ "$tries" -gt 0 ]; do sleep 3; tries=$((tries - 1)); id=$(workspace || true); done
  fi
  if [ -n "$id" ] && write_settings "" "$id"; then say "The stack helper knows your Workspace ($id)."
  else say "No Workspace yet. After you made one: sh dev-stack.sh finish"; fi
fi

say ""
say "Ziffr           $url"
mail_port=$(setting ZIFFR_MAIL_PORT)
say "Mail inbox      http://localhost:${mail_port:-8025}"
say "Automation      $n8n_public"
say "Stack helper    $dir/stack-helper"
say "Installation    $url/installation  (claim it first; the setup code: cd $dir && docker compose logs app | grep 'setup code')"
say "What is left    $url/installation/start"
