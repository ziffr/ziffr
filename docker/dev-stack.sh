#!/bin/sh
# One command for a developer's own stack (ticket #3821, docker/README.md "A developer stack"): Ziffr, Automation (it runs
# on n8n) with its MCP server, and a mail inbox, on this machine only. It asks for an email address and an Automation
# password, installs with install.sh, and, only after a yes, creates an n8n API key for the stack helper.
#
#   sh dev-stack.sh           install, or start again
#   sh dev-stack.sh finish    after you have signed in: the Workspace id for the stack helper
#
# The password is never stored: only its bcrypt hash goes into the settings file (ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH).
# The key goes into the stack helper's own settings file (mode 600, outside any repository) and nowhere else.
# Without a terminal: ZIFFR_AUTOMATION_OWNER_EMAIL, ZIFFR_AUTOMATION_OWNER_PASSWORD, ZIFFR_DEV_API_KEY=yes,
# ZIFFR_DEV_ASSISTANT=yes, ZIFFR_DIR, ZIFFR_IMAGE, ZIFFR_HTTP_PORT and the other ports of docker/README.md.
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

command=${1:-start}
case "$command" in start | finish) ;; *) fail "Use: sh dev-stack.sh [start|finish]" ;; esac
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
ask_password() {
  password=$(ask_secret "Password for Automation's owner (12 characters or more, with a number and a capital)" "$given_password")
  [ "$(printf '%s' "$password" | wc -m | tr -d ' ')" -ge 12 ] || fail "The password needs 12 characters or more."
  case "$password" in *[0-9]*) ;; *) fail "The password needs a number." ;; esac
  case "$password" in *[A-Z]*) ;; *) fail "The password needs a capital letter." ;; esac
}

make_key=""
asked=""
if [ "$command" = start ] && [ ! -f "$dir/.env" ]; then
  email=$(ask "Your email address (for Ziffr and Automation): " "$email")
  case "$email" in
    *\'* | *\"* | *\\* | *[[:space:]]*) fail "That is not an email address." ;;
    ?*@?*) ;;
    *) fail "That is not an email address." ;;
  esac
  ask_password
  asked=1
  if consent; then make_key=1; fi

  if [ -n "$source_checkout" ] && [ -f "$here/compose.yml" ] && [ -f "$here/install.sh" ]; then cp "$here/compose.yml" "$dir/compose.yml"
  else curl -fsSL "${ZIFFR_COMPOSE_URL:-$RELEASE_URL/compose.yml}" -o "$dir/compose.yml" || fail "Could not download compose.yml."; fi
  image=$(sed -n 's|^ *image: *\(docker\.n8n\.io/n8nio/n8n:[0-9.]*\) *$|\1|p' "$dir/compose.yml")
  [ -n "$image" ] || fail "compose.yml names no n8n image."
  hash=$(printf '%s' "$password" | docker run --rm -i --entrypoint node "$image" -e "const b=require('/usr/local/lib/node_modules/n8n/node_modules/bcryptjs');let s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>process.stdout.write(b.hashSync(s,10)))") || fail "Could not prepare the Automation owner account."
  # The redirect is inside the subshell: the file holds the password hash and must not be readable even for a moment.
  (
    umask 077
    {
    say "# A developer stack on this machine only (docker/README.md, \"A developer stack\")."
    say "COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-ziffr-dev}"
    say "ZIFFR_HTTP_PORT=${ZIFFR_HTTP_PORT:-8180}"
    say "ZIFFR_HTTPS_PORT=${ZIFFR_HTTPS_PORT:-8543}"
    say "ZIFFR_MAIL_PORT=${ZIFFR_MAIL_PORT:-8125}"
    say "ZIFFR_AUTOMATION_PORT=${ZIFFR_AUTOMATION_PORT:-5778}"
    say "ZIFFR_AUTOMATION_HOOKS_PORT=${ZIFFR_AUTOMATION_HOOKS_PORT:-5780}"
    [ -z "${ZIFFR_IMAGE:-}" ] || say "ZIFFR_IMAGE=${ZIFFR_IMAGE}"
    say "ZIFFR_ORGANISATION_NAME='Developer stack'"
    say "COMPOSE_PROFILES=automation"
    say "ZIFFR_AUTOMATION_MCP=on"
    say "ZIFFR_REMOTE_MCP=1"
    say "ZIFFR_AUTOMATION_OWNER_EMAIL='${email}'"
    say "ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH='${hash}'"
    } > "$dir/.env"
  )
  # This machine only, not the whole network.
  cat > "$dir/compose.override.yml" << 'YAML'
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
# On every start: the folder and the settings file are the owner's alone, whatever was done to them since.
chmod 700 "$dir"
chmod 600 "$dir/.env"
# The settings file decides, not what this shell happens to have.
unset ZIFFR_HTTP_PORT ZIFFR_HTTPS_PORT ZIFFR_MAIL_PORT ZIFFR_AUTOMATION_PORT ZIFFR_AUTOMATION_HOOKS_PORT COMPOSE_PROJECT_NAME COMPOSE_PROFILES ZIFFR_DOMAIN ZIFFR_SMTP_URL ZIFFR_IMAGE ZIFFR_REMOTE_MCP ZIFFR_AUTOMATION_MCP ZIFFR_AUTOMATION_OWNER_EMAIL ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH
url="http://localhost:$(setting ZIFFR_HTTP_PORT)"
n8n="http://localhost:$(setting ZIFFR_AUTOMATION_PORT)"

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
  say "Make the key yourself: $n8n, Settings, n8n API, Create API key (with an end date; it is full control)."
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
      say "delete it at $n8n, Settings, n8n API (its name starts with \"Ziffr stack helper\")."
    fi
    key=""
  else
    by_hand
  fi
fi
password=""
given_password=""

# The stack helper, out of the image, so that nothing needs npm. It runs with this machine's Node, else in a container.
dc cp app:/app/docker/stack-helper.mjs "$dir/stack-helper.mjs" > /dev/null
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
  say ""
  if command -v claude > /dev/null 2>&1 && [ "$(ask "Add Ziffr, Automation and the stack helper to Claude Code (user scope)? Type yes: " "${ZIFFR_DEV_ASSISTANT:-no}")" = yes ]; then
    claude mcp add --scope user --transport http ziffr-dev "$url/mcp" || say "ziffr-dev was not added (there may be one already)."
    claude mcp add --scope user --transport http n8n-dev "$n8n/mcp-server/http" || say "n8n-dev was not added."
    claude mcp add --scope user ziffr-stack -- "$dir/stack-helper" mcp || say "ziffr-stack was not added."
    say "In Claude Code type /mcp and authenticate ziffr-dev and n8n-dev: that consent is yours."
  else
    say "For your assistant: two remote (HTTP) MCP servers and one local (stdio) server."
    say "{\"mcpServers\":{\"ziffr-dev\":{\"type\":\"http\",\"url\":\"$url/mcp\"},\"n8n-dev\":{\"type\":\"http\",\"url\":\"$n8n/mcp-server/http\"},\"ziffr-stack\":{\"command\":\"$dir/stack-helper\",\"args\":[\"mcp\"]}}}"
    say "Ziffr and n8n-dev each ask you to authenticate the first time."
  fi
  # The link is in the local mail inbox only on a machine of your own: no domain, no mail provider.
  if [ -z "$(setting ZIFFR_SMTP_URL)" ] && [ -z "$(setting ZIFFR_DOMAIN)" ] && interactive; then
    say ""
    say "Open $url, enter $email, and wait here for the sign-in link (Ctrl-C to skip)."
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
say "Mail inbox      http://localhost:$(setting ZIFFR_MAIL_PORT)"
say "Automation      $n8n"
say "Stack helper    $dir/stack-helper"
say "Installation    $url/installation  (claim it first; the setup code: cd $dir && docker compose logs app | grep 'setup code')"
say "What is left    $url/installation/start"
