#!/bin/sh
# One command for a developer's own stack (ticket #3821, docker/README.md "A developer stack"): Ziffr, Automation (it runs
# on n8n) with its MCP server, and a mail inbox, on this machine only. It asks a few questions, installs with install.sh,
# creates an n8n API key for the stack helper only after a typed yes, and walks through the first sign-in. Ziffr's
# ready-made automations are loaded into Automation on every start, switched off; one that is there already is left alone.
#
#   sh dev-stack.sh                                    set up, or start again and carry on, on this machine only
#   sh dev-stack.sh ziffr.example.com n8n.example.com  the same on a server of your own, with https
#   sh dev-stack.sh finish                             do what was skipped, and connect the Workspace to the helper
#   sh dev-stack.sh automations FOLDER...              load the automations (*.json) of folders of your own
#   sh dev-stack.sh remove                             delete this stack and its data, after a typed yes (backups apart)
#
# The password is never stored: only its bcrypt hash goes into the settings file (ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH).
# The key goes into the stack helper's own settings file (mode 600, outside any repository) and nowhere else. What Docker
# and the installer print goes into setup.log in the install folder (mode 600), with secrets and sign-in links removed.
# Without a terminal: ZIFFR_AUTOMATION_OWNER_EMAIL, ZIFFR_AUTOMATION_OWNER_PASSWORD, ZIFFR_DEV_API_KEY=yes,
# ZIFFR_DEV_API_KEY_DAYS (30, 90, 365 or never; 90 if not given), ZIFFR_DEV_ASSISTANT=yes, ZIFFR_DIR, ZIFFR_IMAGE,
# ZIFFR_HTTP_PORT and the other ports of docker/README.md; on a server also ZIFFR_SMTP_URL and ZIFFR_MAIL_FROM.
# ZIFFR_AUTOMATION_PUBLIC (all, hooks or none) is kept in the settings file. Removing always needs a terminal.
set -eu

# The release writes its version here in the copy it attaches (scripts/release-files.mjs); on main it is a placeholder.
ZIFFR_VERSION=0.0.0-dev
# The public key of Ziffr's releases, written here by the same step; empty while releases are not signed.
ZIFFR_RELEASE_KEY=""
RELEASE_URL="https://github.com/ziffr/ziffr/releases/download/v${ZIFFR_VERSION}"
here=$(cd "$(dirname "$0")" 2> /dev/null && pwd || pwd)
# Neighbouring files are used only in a source checkout: a released copy always fetches the files of its own version,
# not whatever happens to lie beside it (a download folder).
source_checkout=""
[ "$ZIFFR_VERSION" != 0.0.0-dev ] || source_checkout=1

# Lines, ticks and rules, in plain ASCII where the terminal cannot show more.
tick="[ok]" skip_mark="-" dot="-" heavy="=" light="-"
if [ "${TERM:-}" != dumb ]; then
  case "${LC_ALL:-${LC_CTYPE:-${LANG:-}}}" in
    *[Uu][Tt][Ff]-8* | *[Uu][Tt][Ff]8*) tick="✓" skip_mark="–" dot="·" heavy="═" light="─" ;;
  esac
fi

say() { printf '%s\n' "$*"; }
# One argument, one line; no argument, an empty line.
lines() { if [ $# -eq 0 ]; then printf '\n'; else printf '%s\n' "$@"; fi; }
rule() { # character -> 64 of it
  drawn=""; count=0
  while [ "$count" -lt 64 ]; do drawn="$drawn$1"; count=$((count + 1)); done
  say "$drawn"
}
done_line() { say "  $tick $*"; }
skip_line() { say "  $skip_mark $*"; }
# A path as people write it, so that lines stay short.
tilde() { case "$1" in "$HOME"/*) printf '~%s' "${1#"$HOME"}" ;; *) printf '%s' "$1" ;; esac; }
fail() { printf 'Ziffr developer stack: %s\n' "$*" >&2; exit 1; }

interactive() { [ -z "${ZIFFR_NONINTERACTIVE:-}" ] && { : < /dev/tty; } 2> /dev/null; }

# Where the person is: before anything is installed ("before"), after that ("after"), or removing ("remove").
phase=before
hidden=""
stopped() { # a cancel, a closed input or Ctrl-C
  [ -z "$hidden" ] || stty echo < /dev/tty 2> /dev/null || true
  lines
  case "$phase" in
    before) say "Cancelled. Nothing was installed." ;;
    remove) say "Cancelled. Nothing was removed." ;;
    removing) say "Partly removed. Run remove again." ;;
    *) lines "Stopped. What is already installed stays." "Continue: sh dev-stack.sh" "Remove: sh dev-stack.sh remove" ;;
  esac
  exit 1
}
trap stopped INT TERM
trap '[ -z "$hidden" ] || stty echo < /dev/tty 2> /dev/null || true' EXIT

# One typed line into REPLY. A closed input, or the word cancel, stops.
read_line() {
  IFS= read -r REPLY < /dev/tty || stopped
  [ "$REPLY" != cancel ] || stopped
}
read_hidden() {
  hidden=1
  stty -echo < /dev/tty
  read_line
  stty echo < /dev/tty
  hidden=""
  printf '\n'
}
# Only the words yes, no and cancel count; there is no default.
yes_no() { # [question] -> 0 for yes, 1 for no
  while :; do
    printf '%sType yes, no or cancel: ' "${1:+$1 }"
    read_line
    case "$REPLY" in yes) return 0 ;; no) return 1 ;; esac
  done
}

dc() { (cd "$dir" && docker compose "$@"); }
setting() { sed -n "s/^$1='\{0,1\}\([^']*\)'\{0,1\}\$/\1/p" "$dir/.env" | head -n 1; }

usage="Use: sh dev-stack.sh [start|finish|automations FOLDER...|remove|ziffr.example.com n8n.example.com]"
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
  remove) command=remove phase=remove ;;
  # "flows" is what an earlier release called it.
  automations | flows)
    command=automations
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
command -v docker > /dev/null 2>&1 || fail "Docker is needed. Get it at https://docs.docker.com/get-docker/ and run this again."
docker info > /dev/null 2>&1 || fail "Docker is not running. Start it, then run this again."
command -v curl > /dev/null 2>&1 || fail "curl is needed. Install it and run this again."

dir=${ZIFFR_DIR:-$HOME/ziffr-dev}
case "$dir" in /*) ;; *) dir="$(pwd)/$dir" ;; esac
# Made only once there is something to put in it, so that a cancel leaves nothing behind.
[ ! -d "$dir" ] || dir=$(cd "$dir" && pwd)
helper_home=${ZIFFR_STACK_HELPER_HOME:-$HOME/.ziffr-stack-helper}
settings="$helper_home/settings.json"
log="$dir/setup.log"
target=dev
email=${ZIFFR_AUTOMATION_OWNER_EMAIL:-}
given_password=${ZIFFR_AUTOMATION_OWNER_PASSWORD:-}
# A password in this shell's environment must not reach the installer or any container.
unset ZIFFR_AUTOMATION_OWNER_PASSWORD
password=""

# --- The log -----------------------------------------------------------------------------------------------------------

# Takes out whatever must never be kept: the setup code, sign-in links, passwords, keys and their hashes.
redact() {
  LC_ALL=C sed \
    -e '/[Ss]etup[ -][Cc]ode/d' \
    -e 's/[A-Z0-9]\{4\}-[A-Z0-9]\{4\}-[A-Z0-9]\{4\}-[A-Z0-9]\{4\}/[removed]/g' \
    -e 's#https\{0,1\}://[^ "]*token[^ "]*#[link removed]#g' \
    -e 's#https\{0,1\}://[^ "]*verify[^ "]*#[link removed]#g' \
    -e 's#https\{0,1\}://[^ "]*confirm[^ "]*#[link removed]#g' \
    -e 's#https\{0,1\}://[^ "]*code=[^ "]*#[link removed]#g' \
    -e 's#\(smtps\{0,1\}://\)[^ "]*@#\1[removed]@#g' \
    -e 's/eyJ[A-Za-z0-9_.-]*/[removed]/g' \
    -e 's#\$2[aby]\$[0-9]*\$[A-Za-z0-9./]*#[removed]#g' \
    -e 's/\(PASSWORD[A-Za-z_]*[=:] *\)[^ ]*/\1[removed]/g' \
    -e 's/\(SECRET[A-Za-z_]*[=:] *\)[^ ]*/\1[removed]/g'
}
# Runs a command with all it prints going to the log. Returns its exit code.
logged() {
  { code=0; "$@" 2>&1 || code=$?; echo "$code" > "$dir/.status"; } | redact >> "$log"
  code=$(cat "$dir/.status")
  rm -f "$dir/.status"
  return "$code"
}
# Fetches only the images that are not here: one built on this machine is in no registry.
download() {
  images=$(dc config --images) || return 1
  for image in $(printf '%s\n' "$images" | sort -u); do
    docker image inspect "$image" > /dev/null 2>&1 || docker pull "$image" || return 1
  done
}
# What a command wrote to the file of errors goes into the log.
log_errors() { [ ! -f "$dir/.err" ] || { redact < "$dir/.err" >> "$log"; rm -f "$dir/.err"; }; }
die() { # what went wrong, what to do
  lines "" "$1" "$2" >&2
  [ ! -f "$log" ] || lines "The log:" "  $(tilde "$log")" >&2
  exit 1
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
# Downloads file $1 of this version to $2 and checks it; ends the run when either fails.
release_file() {
  logged curl -fsSL "$RELEASE_URL/$1" -o "$2" || die "The setup files did not download." "Check your connection, then run: sh dev-stack.sh"
  signed=$(mktemp -d "$dir/.signed.XXXXXX")
  signed_release "$RELEASE_URL" "$signed" "$ZIFFR_VERSION" && checked "$signed" "$1" "$2" ||
    { rm -rf "$signed" "$2"; die "The setup files could not be checked." "Nothing of them was run. See docker/README.md, \"Checking downloads\"."; }
  rm -rf "$signed"
}

# --- Answers, kept so that a later run carries on -----------------------------------------------------------------------

saved() { [ ! -f "$dir/setup-answers" ] || sed -n "s/^$1=//p" "$dir/setup-answers" | head -n 1; }
remember() { # name value
  (umask 077; { [ ! -f "$dir/setup-answers" ] || grep -v "^$1=" "$dir/setup-answers" || true; say "$1=$2"; } > "$dir/setup-answers.new") \
    && mv -f "$dir/setup-answers.new" "$dir/setup-answers"
}

# --- Releases ----------------------------------------------------------------------------------------------------------

# The newest released Ziffr as "1.2.3", or nothing when it cannot be asked. One request to GitHub, nothing sent with it.
latest_release() {
  { curl -s -I -m 3 -o /dev/null -w '%{redirect_url}' https://github.com/ziffr/ziffr/releases/latest 2> /dev/null || true; } \
    | sed -n 's|^https://github\.com/ziffr/ziffr/releases/tag/v\([0-9]\{1,4\}\.[0-9]\{1,4\}\.[0-9]\{1,4\}\)$|\1|p'
}
# True when release $1 is newer than release $2.
newer() { [ "$1" != "$2" ] && [ "$(printf '%s\n%s\n' "$1" "$2" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)" = "$1" ]; }
# The release compose.yml starts, or nothing for a build that is no release.
installed_release() { sed -n 's|^ *image: *\${ZIFFR_IMAGE:-ghcr\.io/ziffr/ziffr:\([0-9][0-9]*\.[0-9][0-9]*\.[0-9][0-9]*\)[@}].*|\1|p' "$dir/compose.yml" 2> /dev/null | head -n 1; }
# Says when there is a newer Ziffr than this script installs. Silent offline, and with ZIFFR_UPDATE_CHECK=false.
update_notice() {
  [ -z "$source_checkout" ] || return 0
  ! grep -qE '^ZIFFR_UPDATE_CHECK=.?false' "$dir/.env" || return 0
  latest=$(latest_release)
  [ -n "$latest" ] && newer "$latest" "$ZIFFR_VERSION" || return 0
  lines "" "Ziffr $latest is available (you have $ZIFFR_VERSION). To update:" \
    "  curl -fsSLO https://github.com/ziffr/ziffr/releases/latest/download/dev-stack.sh && sh dev-stack.sh"
}

# --- Starter Kits -------------------------------------------------------------------------------------------------------

# Ziffr's Marketplace Keys, public: what a kit's signature is checked with, until the image ships them itself.
marketplace_keys="signing:mBgt/kid3Q5RnPkG9munuLbanCJYk1fZQ/emb6qOWQQ=,reserve:c5t/6nMP2VCnQHQNWLJp9RDCr9UqoBj9BBraSpJzxBA="
has_setting() { grep -qE "^[[:space:]]*(export[[:space:]]+)?($1)[[:space:]]*=" "$dir/.env"; }
# Starter Kit drafts and the Marketplace, on a developer stack only. What the settings file already says is kept, also
# "off". The connection goes in as a default, so that the Installation settings page can still switch it off.
starter_kit_settings() {
  add=""
  has_setting ZIFFR_PACK_DRAFTS || add="ZIFFR_PACK_DRAFTS=1"
  has_setting "ZIFFR_MARKETPLACE|ZIFFR_MARKETPLACE_DEFAULT" || add="$add ZIFFR_MARKETPLACE_DEFAULT=on"
  # Another Marketplace has keys of its own, which its owner names.
  has_setting "ZIFFR_MARKETPLACE_PUBLIC_KEY|ZIFFR_MARKETPLACE_URL" || add="$add ZIFFR_MARKETPLACE_PUBLIC_KEY='$marketplace_keys'"
  [ -n "$add" ] || return 0
  # awk ends a last line that has no line break, so that nothing is glued to it.
  (umask 077; { awk 1 "$dir/.env"; for line in $add; do say "$line"; done; } > "$dir/.env.new") && mv -f "$dir/.env.new" "$dir/.env" || return 1
  [ -n "$new_install" ] || lines "  Added to the settings for Starter Kits: drafts, and the" \
    "  Marketplace (your server talks to marketplace.ziffr.net)." \
    "  To switch it off: Installation settings, Marketplace."
}

# --- Questions ---------------------------------------------------------------------------------------------------------

intro_head() {
  lines ""
  rule "$heavy"
  say "  Ziffr developer setup    version $ZIFFR_VERSION"
  rule "$heavy"
  lines ""
}
intro() {
  license_ref=v$ZIFFR_VERSION
  [ -z "$source_checkout" ] || license_ref=main
  lines \
    "Ziffr keeps your numbers. It never goes into your other" \
    "systems to fetch them: numbers are sent to Ziffr, typed in by" \
    "people or delivered by a program." \
    "" \
    "One way to deliver them is an automation tool: it reads a" \
    "number from, say, your CRM and sends it to Ziffr on a" \
    "schedule. For convenience, we include one called n8n." \
    "" \
    "n8n is not part of Ziffr. It is made by another company and" \
    "you use it under their terms. It is free for your own" \
    "company's internal use and for personal, non-commercial use." \
    "You may not offer it to others as a service. Ziffr gives you" \
    "no rights to n8n; following its terms is your part." \
    "n8n can change them at any time: check the current ones," \
    "and that your use complies:" \
    "  https://docs.n8n.io/sustainable-use-license/" \
    ""
  if [ -n "$domain" ]; then say "Five steps:"; else say "Four steps:"; fi
  lines \
    "  1  Answer a few questions (you)" \
    "  2  Install (automatic)" \
    "  3  Sign in and set up your Ziffr (you, in your browser)"
  if [ -n "$domain" ]; then lines "  4  Protect n8n (you, in your browser)" "  5  Connect your assistant (you)"
  else say "  4  Connect your assistant (you)"; fi
  lines "" \
    "So that you can make and publish Starter Kits, this stack" \
    "has Starter Kit drafts and the Marketplace switched on: your" \
    "server talks to marketplace.ziffr.net. To switch the" \
    "Marketplace off: Installation settings, Marketplace."
  lines "" "Ziffr itself is under the Business Source License 1.1:" \
    "  https://github.com/ziffr/ziffr/blob/$license_ref/LICENSE" ""
}
header() { # number title
  total=4
  [ -z "$domain" ] || total=5
  lines "" "$light$light Step $1 of $total $dot $2 $light$light" ""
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
# Typed twice and asked again until it fits. Without a terminal it is the one from the environment.
ask_password() {
  if ! interactive; then
    password=$given_password
    problem=$(password_fault "$password")
    [ -z "$problem" ] || fail "$problem"
    return 0
  fi
  lines "A password for n8n. At least 12 characters, with a capital" "letter and a number. Nothing shows while you type."
  while :; do
    printf 'Password, or cancel: '
    read_hidden
    password=$REPLY
    problem=$(password_fault "$password")
    if [ -z "$problem" ]; then
      printf 'Once more: '
      read_hidden
      [ "$REPLY" != "$password" ] || break
      problem="Those two did not match."
    fi
    say "$problem Try again."
  done
  done_line "Password set"
}
is_email() {
  case "$1" in
    *\'* | *\"* | *\\* | *[[:space:]]*) return 1 ;;
    ?*@?*) return 0 ;;
    *) return 1 ;;
  esac
}
ask_email() {
  if ! interactive; then is_email "$email" || fail "That is not an email address. Set ZIFFR_AUTOMATION_OWNER_EMAIL."; return 0; fi
  say "Your email address, to sign in to Ziffr and n8n."
  while :; do
    printf 'Type it, or cancel: '
    read_line
    email=$REPLY
    ! is_email "$email" || break
    say "That is not an email address."
  done
  lines ""
}

# How long a new key works. A server's key works from anywhere, so there it always ends.
key_days=${ZIFFR_DEV_API_KEY_DAYS:-90}
choose_days() {
  if ! interactive; then
    [ -z "$domain" ] || [ "$key_days" != never ] || fail "On a server the key needs an end date: set ZIFFR_DEV_API_KEY_DAYS to 30, 90 or 365."
    return 0
  fi
  lines "" "How long should the key work?"
  if [ -z "$domain" ]; then say "1) 30 days  2) 90 days  3) 1 year  4) until you delete it"; numbers="1, 2, 3, 4"
  else say "1) 30 days  2) 90 days  3) 1 year"; numbers="1, 2, 3"; fi
  while :; do
    printf 'Type %s or cancel: ' "$numbers"
    read_line
    [ -z "$domain" ] || [ "$REPLY" != 4 ] || REPLY=""
    case "$REPLY" in
      1) key_days=30 ;; 2) key_days=90 ;; 3) key_days=365 ;; 4) key_days=never ;;
      *) continue ;;
    esac
    return 0
  done
}

# The yes that creates a key. At a terminal only a typed yes counts.
consent() {
  lines ""
  rule "$light"
  lines \
    "Let your AI assistant work with n8n?" \
    "" \
    "An AI assistant is a program you chat with that can also do" \
    "things for you, for example Claude Code, Codex, Gemini CLI or" \
    "Cursor. You could tell it:" \
    "  \"Fetch our won deals from the CRM every Monday and send" \
    "  them to Ziffr.\"" \
    "and it builds that automation in n8n for you." \
    "" \
    "For this it needs a key to n8n. Anyone who has the key can" \
    "change or delete any automation, and use the logins saved in" \
    "n8n."
  if [ -z "$domain" ]; then say "You can delete the key in n8n at any time."
  else lines "This server has a domain, so the key also works over the" "internet."; fi
  lines "" "No assistant? Type no. You can do this later."
  rule "$light"
  if interactive; then
    if ! yes_no; then return 1; fi
  else
    [ "${ZIFFR_DEV_API_KEY:-no}" = yes ] || return 1
  fi
  choose_days
}
ask_claude() { # -> 0 to connect Claude Code
  if ! interactive; then [ "${ZIFFR_DEV_ASSISTANT:-no}" = yes ]; return; fi
  lines "" "Do you use Claude Code? We can connect it for you. For" \
    "another assistant, we save the settings to a file and tell you" \
    "where it is."
  yes_no
}

# --- n8n jobs ----------------------------------------------------------------------------------------------------------

# A tar of the folder's own *.json files: regular ones at its top only, so a link never carries another file along.
pack_automations() (
  cd "$1" || exit 1
  set --
  for f in *.json; do
    if [ -f "$f" ] && [ ! -L "$f" ]; then set -- "$@" "./$f"; fi
  done
  [ $# -gt 0 ] || { say "No automations (*.json files) in this folder." >&2; exit 1; }
  COPYFILE_DISABLE=1 tar -cf - "$@"
)
# Loads the automations of folder $2 on this machine (empty: Ziffr's own, out of the app image); $1 starts the id of one
# that brings none. Those already there are left alone (the "flows" job of dev-stack.mjs).
load_automations() {
  origin=""
  [ -z "$2" ] || origin=$(cd "$2" && pwd -P) || return 1
  { if [ -n "$2" ]; then pack_automations "$2"; else dc exec -T app tar -C /app/docker/flows -cf - . < /dev/null; fi; } \
    | dc exec -T automation sh -c 'rm -rf /tmp/ziffr-flows && mkdir /tmp/ziffr-flows && tar -xf - -C /tmp/ziffr-flows' || return 1
  address=$(dc exec -T app sh -c '. /keys/app.env; printf %s "$ZIFFR_AUTOMATION_ZIFFR_URL"' < /dev/null) || return 1
  dc exec -T automation sh -c '. /ziffr/automation.env && exec node -e "$@"' sh "$jobs" flows /tmp/ziffr-flows "$1" "$origin" "$address" < /dev/null
}
# The same, keeping what n8n prints in the log. Prints the job's own last line.
load_and_log() {
  out=$(load_automations "$1" "$2" 2> "$dir/.err") || { log_errors; return 1; }
  log_errors
  printf '%s\n' "$out" | redact >> "$log"
  printf '%s\n' "$out" | grep '^Ready-made automations:' || true
}

# The saved key of this stack's own target, nothing when that target is absent or for another n8n. The settings file is
# read in the app container: it holds other n8n's keys too, so it never enters Automation's.
own_key() { [ -f "$settings" ] && dc exec -T app node -e "$jobs" own "$target" "$n8n" "$work" "$(saved mark)" < "$settings" 2> /dev/null; }
has_key() { [ -n "$(own_key)" ]; }

# Whether n8n turns the saved key away: it has ended, or somebody deleted it. Only that one key goes to Automation.
key_dead() { [ "$(own_key | dc exec -T automation node -e "$jobs" check http://127.0.0.1:5678 2> /dev/null)" = dead ]; }

# --- Claude Code -------------------------------------------------------------------------------------------------------

# What Claude Code has under a name, nothing when it has no such entry. Asked from /, where no project's own entry hides
# the user's one.
claude_has() { (cd / && claude mcp get "$1" 2> /dev/null) || true; }
# Whether the user-scope entry of that name is this stack's. Ports are reused by other stacks, the folder is not: an
# address counts only beside this folder's stack helper entry, or, without any such entry, when this folder added it.
claude_mine() { # name, what it points at
  have=$(claude_has "$1")
  case "$have" in *"Scope: User"*"$2"*) ;; *) return 1 ;; esac
  [ "$1" != ziffr-stack ] || return 0
  helper=$(claude_has ziffr-stack)
  case "$helper" in
    *" $dir/stack-helper"*) return 0 ;;
    "") [ "$(saved "added_$1")" = yes ] ;;
    *) return 1 ;;
  esac
}
# Adds one entry unless one of that name is there: one that points elsewhere is somebody's own and is left.
claude_entry() { # name, what shows it is this stack's, then the arguments of "claude mcp add"
  name=$1 mine=$2
  shift 2
  have=$(claude_has "$name")
  case "$have" in
    "") logged claude mcp add --scope user "$@" || return 1
      remember "added_$name" yes ;;
    *"$mine"*) ;;
    *) lines "  Claude Code already has another \"$name\". It was left as it is."; return 1 ;;
  esac
}
connect_claude() {
  ok=1
  claude_entry ziffr-dev "$url/mcp" --transport http ziffr-dev "$url/mcp" || ok=""
  claude_entry n8n-dev "$n8n_public/mcp-server/http" --transport http n8n-dev "$n8n_public/mcp-server/http" || ok=""
  claude_entry ziffr-stack "$dir/stack-helper" ziffr-stack -- "$dir/stack-helper" mcp || ok=""
  [ -n "$ok" ]
}

# --- The stack helper's settings ----------------------------------------------------------------------------------------

# The stack helper's settings with $1 (a new key or empty) and $2 (the Workspace id or empty), on standard output.
merged() {
  old=""
  [ ! -f "$settings" ] || old=$(cat "$settings") || return 1
  printf '%s\n%s' "$1" "$old" | dc exec -T app node -e "$jobs" merge "$target" "$n8n" "$url" "$2" "$work" "$(saved mark)"
}
# Whether write_settings would work: asked before a key is made that would then have nowhere to go.
can_write() {
  mkdir -p "$helper_home" "$work" && chmod 700 "$helper_home" && [ ! -d "$settings" ] && merged check "" > /dev/null 2> "$dir/.err" \
    && (umask 077; : > "$settings.new") && rm -f "$settings.new"
}
write_settings() {
  mkdir -p "$helper_home" "$work" && chmod 700 "$helper_home" || return 1
  new=$(merged "$1" "$2" 2> "$dir/.err") || { log_errors; return 1; }
  (umask 077; printf '%s\n' "$new" > "$settings.new") && mv -f "$settings.new" "$settings" && chmod 600 "$settings" || return 1
  # The mark (a hash) of this folder's own key: the settings file is shared, and another stack may get the same ports.
  saved_key=$1
  [ -n "$saved_key" ] || [ -n "$(saved mark)" ] || saved_key=$(own_key)
  [ -z "$saved_key" ] || remember mark "$(printf '%s' "$saved_key" | dc exec -T app node -e "$jobs" mark)"
  saved_key=""
}
# The day a key made now ends, written the ISO way; BSD and GNU date differ.
end_date() { date -v+"$1"d +%Y-%m-%d 2> /dev/null || date -d "+$1 days" +%Y-%m-%d; }
key_line() { # the saved end of this stack's key
  case "$(saved key_until)" in
    "") done_line "Key for your assistant" ;;
    never) done_line "Key for your assistant, works until you delete it" ;;
    *) done_line "Key for your assistant, works until $(saved key_until)" ;;
  esac
}
by_hand() { lines "  You can make one in n8n, under Settings, n8n API:" "  $n8n_public"; }

# Makes the key with the password, which is asked for again when this run has not had it.
make_key() {
  if [ -z "$password" ]; then
    if interactive; then
      lines "" "  Your n8n password, to make the key. Nothing shows while you" "  type."
      printf '  Password, or cancel: '
      read_hidden
      password=$REPLY
    else password=$given_password; fi
  fi
  if ! can_write; then
    if grep -q "of another stack" "$dir/.err" 2> /dev/null; then
      lines "  No key was made: the stack helper's settings already hold a" "  \"$target\" entry of another stack. If that stack is gone, take" "  the entry out of:" "    $(tilde "$settings")"
    else lines "  No key was made, because this file cannot be written:" "    $(tilde "$settings")"; fi
    log_errors
  elif ! key=$(printf '%s' "$password" | dc exec -T automation node -e "$jobs" key http://127.0.0.1:5678 "$email" "$key_days" 2> "$dir/.err"); then
    log_errors
    lines "  n8n did not make the key (a wrong password does this)." "  To try again: sh dev-stack.sh finish"
    by_hand
  elif write_settings "$key" ""; then
    log_errors
    if [ "$key_days" = never ]; then remember key_until never; done_line "Key created, works until you delete it"
    else remember key_until "$(end_date "$key_days")"; done_line "Key created, works until $(saved key_until)"; fi
    lines "  Saved in: $(tilde "$settings")"
    [ -n "$new_install" ] || lines "  Delete older keys in n8n (Settings, n8n API) whose name" "  starts with \"Ziffr stack helper\"."
  else
    lines "  The key was made but could not be saved. Delete it at" "  $n8n_public, Settings, n8n API" "  (its name starts with \"Ziffr stack helper\")."
  fi
  key=""
}

# The image of the app as this stack names it, digest included: from its container, else ZIFFR_IMAGE, else compose.yml.
# Only a source checkout may end at main's tag: a released copy never runs an image its checked files do not name.
app_image() {
  found=""
  id=$(dc ps -a -q app 2> /dev/null < /dev/null | head -n 1)
  [ -z "$id" ] || found=$(docker inspect -f '{{.Config.Image}}' "$id" 2> /dev/null) || found=""
  [ -n "$found" ] || found=$(setting ZIFFR_IMAGE)
  [ -n "$found" ] || found=$(sed -n 's|.*ZIFFR_IMAGE:-\([^}]*\)}.*|\1|p' "$dir/compose.yml" 2> /dev/null | head -n 1)
  [ -n "$found" ] || [ -z "$source_checkout" ] || found=ghcr.io/ziffr/ziffr:main
  printf '%s' "$found"
}

# --- Remove ------------------------------------------------------------------------------------------------------------

# The files this script and the installer put into the folder. Anything else there is the person's own and stays.
own_files=".env.new compose.yml compose.yml.download compose.yml.previous compose.yml.update-new update.sh .update-in-progress compose.override.yml install.sh stack-helper stack-helper.mjs setup.log setup-answers setup-answers.new assistant-settings.json .status .err"

# Takes this stack's target out of the stack helper's settings, with a job of dev-stack.mjs in the running app, or in a
# container of its image when the stack is not running.
drop_helper_entry() {
  [ -f "$settings" ] || return 0
  new=""
  dropped=""
  if jobs=$(dc exec -T app cat /app/docker/dev-stack.mjs < /dev/null 2> /dev/null) && [ -n "$jobs" ]; then
    new=$(dc exec -T app node -e "$jobs" drop "$target" "$n8n" "$work" "$(saved mark)" < "$settings" 2> /dev/null) && dropped=1
  else
    image=$(app_image)
    [ -z "$image" ] || jobs=$(docker run --rm --entrypoint cat "$image" /app/docker/dev-stack.mjs < /dev/null 2> /dev/null) && [ -n "$jobs" ] \
      && new=$(docker run --rm -i --entrypoint node "$image" -e "$jobs" drop "$target" "$n8n" "$work" "$(saved mark)" < "$settings" 2> /dev/null) && dropped=1
  fi
  if [ -z "$dropped" ]; then
    lines "  Could not edit the stack helper's settings. Take the target" "  \"$target\" out of this file yourself:" "    $(tilde "$settings")"
  elif [ -n "$new" ]; then
    (umask 077; printf '%s\n' "$new" > "$settings.new") && mv -f "$settings.new" "$settings"
    done_line "Stack helper settings for this stack removed"
  fi
}
# Only a folder this script set up: install.sh does not write that first line, and a normal installation must never be
# taken for a developer stack.
developer_stack() {
  [ -f "$dir/.env" ] && [ "$dir" != "$HOME" ] && [ "$dir" != / ] && [ -n "$(setting COMPOSE_PROJECT_NAME)" ] \
    && case "$(head -n 1 "$dir/.env")" in "# A developer stack (docker/README.md"*) ;; *) false ;; esac
}
# Everything is named: nothing in the shell or in the working folder may point Docker at another project.
down_stack() {
  set -- -p "$(setting COMPOSE_PROJECT_NAME)" --project-directory "$dir" --env-file "$dir/.env" -f "$dir/compose.yml"
  [ ! -f "$dir/compose.override.yml" ] || set -- "$@" -f "$dir/compose.override.yml"
  docker compose "$@" down -v --remove-orphans
}
remove_stack() {
  interactive || fail "Removing deletes the stack's data and needs a typed yes. Run it at a terminal."
  lines "" "This deletes this developer stack and its data: every number," "every automation and every saved login. It cannot be undone." "  Containers and volumes of \"$(setting COMPOSE_PROJECT_NAME)\"" "  The folder: $(tilde "$dir")" "  Its entry in the stack helper's settings"
  [ -z "$(ls -A "$work" 2> /dev/null)" ] || lines "Automations saved as files in its automations folder are kept."
  lines ""
  yes_no "Delete the stack?" || stopped
  # update.sh's backups hold the database and the keys, so they go only on their own yes.
  drop_backups=""
  if [ -d "$dir/backups" ]; then
    lines "" "Backups of this stack, with your data and keys, are in:" "    $(tilde "$dir/backups")"
    if yes_no "Delete these backups too?"; then drop_backups=1; fi
  fi
  entries=""
  if command -v claude > /dev/null 2>&1; then
    ! claude_mine ziffr-dev "$url/mcp" || entries="$entries ziffr-dev"
    ! claude_mine n8n-dev "$n8n_public/mcp-server/http" || entries="$entries n8n-dev"
    ! claude_mine ziffr-stack " $dir/stack-helper" || entries="$entries ziffr-stack"
  fi
  forget=""
  if [ -n "$entries" ]; then
    lines "" "Claude Code is connected to this stack:$entries."
    if yes_no "Remove these from Claude Code too?"; then forget=1; fi
  fi
  lines ""
  phase=removing
  drop_helper_entry
  logged down_stack || die "Docker could not remove the stack." "Check that Docker is running, then run: sh dev-stack.sh remove"
  done_line "Containers and data removed"
  if [ -n "$forget" ]; then
    for name in $entries; do claude mcp remove --scope user "$name" > /dev/null 2>&1 || say "  Could not remove $name from Claude Code."; done
    done_line "Removed from Claude Code"
  elif [ -n "$entries" ]; then
    say "  To remove them from Claude Code later:"
    for name in $entries; do say "    claude mcp remove --scope user $name"; done
  elif ! command -v claude > /dev/null 2>&1; then
    lines "  If you added it to Claude Code, remove it there with:" "    claude mcp remove --scope user ziffr-dev" \
      "    claude mcp remove --scope user n8n-dev" "    claude mcp remove --scope user ziffr-stack"
  fi
  # Not to be cut in two: without .env a later "remove" would no longer know this folder.
  trap '' INT TERM
  for f in $own_files; do rm -f "$dir/$f"; done
  # What update.sh leaves when it is cut off: folders.
  rm -rf "$dir/.update.lock"
  for f in "$dir"/.update.??????; do [ ! -d "$f" ] || rm -rf "$f"; done
  [ -z "$drop_backups" ] || rm -rf "$dir/backups"
  # Last: without it a later "remove" would not know this folder.
  rm -f "$dir/.env"
  # Only an empty one goes: what is in it may be the only copy of the person's work.
  rmdir "$work" 2> /dev/null || true
  if rmdir "$dir" 2> /dev/null; then done_line "Folder removed"
  else
    [ ! -d "$work" ] || lines "  Your automations are kept in:" "    $(tilde "$work")"
    [ ! -d "$dir/backups" ] || lines "  Backups with your data and keys are kept in:" "    $(tilde "$dir/backups")"
    [ -z "$(ls -A "$dir" | grep -vxE 'automations|backups')" ] || lines "  Files of your own are left in:" "    $(tilde "$dir")"
  fi
  [ ! -d "$helper_home/backups/$target" ] || lines "  Backups the stack helper made are kept in:" "    $(tilde "$helper_home/backups/$target")"
  lines "" "Removed."
}

# --- Start -------------------------------------------------------------------------------------------------------------

new_install=""
want_key=""
want_claude=""
[ ! -f "$dir/.env" ] || { [ "$command" = remove ] || phase=after; }
work="$dir/automations"
if [ -n "$domain" ] && [ -f "$dir/.env" ]; then
  [ "$(setting ZIFFR_DOMAIN)" = "$domain" ] && [ "$(setting ZIFFR_AUTOMATION_DOMAIN)" = "$automation_domain" ] \
    || fail "$dir is already set up for another place. Use another folder with ZIFFR_DIR."
fi
if [ "$command" = start ] && [ ! -f "$dir/.env" ]; then
  new_install=1
  project=${COMPOSE_PROJECT_NAME:-ziffr-dev}
  if docker volume inspect "${project}_db" > /dev/null 2>&1 || docker volume inspect "${project}_automation-data" > /dev/null 2>&1; then
    fail "Docker still has data of an earlier '$project', but its settings are not in $dir. Run this with its folder (ZIFFR_DIR=...), or start a separate one (COMPOSE_PROJECT_NAME=another-name)."
  fi
  organisation=${ZIFFR_ORGANISATION_NAME:-Developer stack}
  case "$organisation" in *\'*) fail "The organisation's name cannot contain a single quote." ;; esac
  intro_head
  intro
  if interactive; then
    yes_no "Do you want to set this up?" || stopped
  fi
  header 1 "A few questions"
  ! interactive || lines "Type cancel at any question to stop. Nothing is installed yet." ""
  ask_email
  ask_password
  if consent; then want_key=yes; else want_key=no; fi
  if ask_claude; then want_claude=yes; else want_claude=no; fi

  smtp=""
  from=""
  if [ -n "$domain" ]; then
    lines "" "Ziffr needs a mail server to email sign-in links. Without one" "they stay on this server, where only you can read them."
    if interactive; then
      if yes_no "Add your mail server now?"; then
        lines "Your mail server, like smtps://user:password@host:465"
        while :; do
          printf 'Type it, or cancel: '
          read_hidden
          case "$REPLY" in smtp://?* | smtps://?*) break ;; esac
          say "It starts with smtp:// or smtps://."
        done
        smtp=$REPLY
        lines "Who should the emails come from? For example:" "  Ziffr <ziffr@$domain>"
        while :; do
          printf 'Type it, or cancel: '
          read_line
          [ -z "$REPLY" ] || break
        done
        from=$REPLY
      fi
    else
      smtp=${ZIFFR_SMTP_URL:-}
      [ -z "$smtp" ] || from=${ZIFFR_MAIL_FROM:-Ziffr <ziffr@$domain>}
    fi
    case "$smtp$from" in *\'*) fail "The mail settings cannot contain a single quote." ;; esac
  fi
fi
if [ "$command" = start ] && [ -z "$new_install" ]; then
  [ -f "$dir/.env" ] && [ -n "$(setting ZIFFR_AUTOMATION_OWNER_EMAIL)" ] || fail "$dir holds a different Ziffr setup. Use another folder with ZIFFR_DIR."
  intro_head
  say "Carrying on where you left off."
  header 1 "A few questions"
  done_line "Questions answered"
fi
if [ "$command" != start ]; then
  # Said before anything in the folder is touched, even its file modes.
  if [ "$command" = remove ]; then
    developer_stack || { say "Nothing to remove: there is no developer stack in $(tilde "$dir")."; exit 0; }
    [ -f "$dir/compose.yml" ] || die "compose.yml is missing, so nothing was removed." "Put it back into $(tilde "$dir"), then run: sh dev-stack.sh remove"
  fi
  [ -f "$dir/.env" ] || fail "Nothing is set up yet. Run: sh dev-stack.sh"
  [ -n "$(setting ZIFFR_AUTOMATION_OWNER_EMAIL)" ] || fail "$dir holds a different Ziffr setup. Use another folder with ZIFFR_DIR."
fi

if [ "$command" = start ]; then
  phase=after
  header 2 "Installing"
  lines "The first time takes a few minutes. Nothing to do." ""
  mkdir -p "$dir"
  chmod 700 "$dir"
  dir=$(cd "$dir" && pwd)
  log="$dir/setup.log"
  work="$dir/automations"
fi
(umask 077; : >> "$log")
chmod 600 "$log"

if [ -n "$new_install" ]; then
  if [ -n "$source_checkout" ] && [ -f "$here/compose.yml" ] && [ -f "$here/install.sh" ]; then cp "$here/compose.yml" "$dir/compose.yml"
  elif [ -n "${ZIFFR_COMPOSE_URL:-}" ] && [ "$ZIFFR_COMPOSE_URL" != "$RELEASE_URL/compose.yml" ]; then
    # An address you chose yourself is not checked.
    logged curl -fsSL "$ZIFFR_COMPOSE_URL" -o "$dir/compose.yml" || die "The setup files did not download." "Check your connection, then run: sh dev-stack.sh"
  else release_file compose.yml "$dir/compose.yml"; fi
  image=$(sed -n 's|^ *image: *\(docker\.n8n\.io/n8nio/n8n:[0-9.]*\(@sha256:[0-9a-f]*\)\{0,1\}\) *$|\1|p' "$dir/compose.yml")
  [ -n "$image" ] || die "compose.yml names no n8n image." "Delete the folder's compose.yml, then run: sh dev-stack.sh"
  hash=$(printf '%s' "$password" | docker run --rm -i --entrypoint node "$image" -e "const b=require('/usr/local/lib/node_modules/n8n/node_modules/bcryptjs');let s='';process.stdin.on('data',(d)=>s+=d).on('end',()=>process.stdout.write(b.hashSync(s,10)))" 2> "$dir/.err") \
    || { log_errors; die "Your n8n account could not be prepared." "Check that Docker has disk space, then run: sh dev-stack.sh"; }
  log_errors
  if [ -z "$domain" ]; then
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
    http_port=${ZIFFR_HTTP_PORT:-$(free_port 8180)}
    https_port=${ZIFFR_HTTPS_PORT:-$(free_port 8543)}
    mail_port=${ZIFFR_MAIL_PORT:-$(free_port 8125)}
    automation_port=${ZIFFR_AUTOMATION_PORT:-$(free_port 5778)}
    hooks_port=${ZIFFR_AUTOMATION_HOOKS_PORT:-$(free_port $((automation_port + 2)))}
  fi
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
  if interactive; then
    remember key "$want_key"
    remember claude "$want_claude"
    remember days "$key_days"
  fi
fi

email=$(setting ZIFFR_AUTOMATION_OWNER_EMAIL)
# Given in this shell: kept, or the next start would open again what was closed.
if [ "$command" = start ] && [ -n "$exposed" ]; then
  (umask 077; { grep -v '^ZIFFR_AUTOMATION_PUBLIC=' "$dir/.env" || true; say "ZIFFR_AUTOMATION_PUBLIC=$exposed"; } > "$dir/.env.new") && mv -f "$dir/.env.new" "$dir/.env"
fi
# On every start: the folder and the settings file are the owner's alone, whatever was done to them since.
chmod 700 "$dir"
chmod 600 "$dir/.env"
# So that the app names this script when a newer Ziffr is out.
[ "$command" != start ] || has_setting ZIFFR_INSTALL_KIND \
  || { (umask 077; { awk 1 "$dir/.env"; say "ZIFFR_INSTALL_KIND=developer"; } > "$dir/.env.new") && mv -f "$dir/.env.new" "$dir/.env"; } \
  || die "The settings could not be written." "Check that the disk has space, then run: sh dev-stack.sh"
[ "$command" != start ] || starter_kit_settings || die "The settings could not be written." "Check that the disk has space, then run: sh dev-stack.sh"
# The settings file decides, not what this shell happens to have.
unset ZIFFR_HTTP_PORT ZIFFR_HTTPS_PORT ZIFFR_MAIL_PORT ZIFFR_AUTOMATION_PORT ZIFFR_AUTOMATION_HOOKS_PORT ZIFFR_AUTOMATION_PUBLIC ZIFFR_AUTOMATION_OWNER ZIFFR_AUTOMATION_EDITOR_URL ZIFFR_AUTOMATION_WEBHOOK_URL COMPOSE_PROJECT_NAME COMPOSE_PROFILES COMPOSE_FILE COMPOSE_ENV_FILES COMPOSE_DISABLE_ENV_FILE ZIFFR_DOMAIN ZIFFR_AUTOMATION_DOMAIN ZIFFR_SMTP_URL ZIFFR_MAIL_FROM ZIFFR_ORGANISATION_NAME ZIFFR_IMAGE ZIFFR_REMOTE_MCP ZIFFR_AUTOMATION_MCP ZIFFR_AUTOMATION_OWNER_EMAIL ZIFFR_AUTOMATION_OWNER_PASSWORD_HASH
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
mail_port=$(setting ZIFFR_MAIL_PORT)
mail_url="http://localhost:${mail_port:-8025}"
smtp_set=$(setting ZIFFR_SMTP_URL)

if [ "$command" = remove ]; then
  remove_stack
  exit 0
fi

# A stack that is there already: never back to an older release, and backed up before it moves to a newer one.
keep_newer=""
if [ "$command" = start ] && [ -z "$new_install" ] && [ -z "$source_checkout" ] && [ -z "$(setting ZIFFR_IMAGE)" ]; then
  running=$(installed_release)
  if [ -n "$running" ] && newer "$running" "$ZIFFR_VERSION"; then
    keep_newer=1
    lines "This stack runs Ziffr $running, newer than this script ($ZIFFR_VERSION)." "It stays on $running."
  elif [ -n "$running" ] && newer "$ZIFFR_VERSION" "$running"; then
    release_file update.sh "$dir/update.sh"
    say "Backing up, then updating from Ziffr $running to $ZIFFR_VERSION. This can take a few minutes."
    # The backup needs the database, also when the stack is stopped.
    logged dc up --no-start --no-recreate && logged dc up -d --wait db || die "The database did not start, so nothing was updated." "What happened is in $(tilde "$log")."
    (cd "$dir" && logged sh update.sh "$ZIFFR_VERSION") \
      || die "The update did not go through." "What happened is in $(tilde "$log"). Your data is kept."
    done_line "Backed up (in $(tilde "$dir/backups")) and updated"
  fi
fi

if [ -n "$keep_newer" ]; then
  logged dc up -d --wait || die "Ziffr did not start." "Check that Docker has enough memory and disk space, then run: sh dev-stack.sh"
  done_line "Ziffr started"
elif [ "$command" = start ]; then
  installer="$here/install.sh"
  if [ -z "$source_checkout" ] || [ ! -f "$installer" ]; then
    installer="$dir/install.sh"
    release_file install.sh "$installer"
  fi
  compose_url=${ZIFFR_COMPOSE_URL:-}
  [ -n "$compose_url" ] || [ "$installer" != "$here/install.sh" ] || [ ! -f "$here/compose.yml" ] || compose_url="file://$here/compose.yml"
  logged download || die "The images did not download." "Check your connection, then run: sh dev-stack.sh"
  done_line "Downloaded"
  logged env ZIFFR_NONINTERACTIVE=1 ZIFFR_DEV_STACK=1 ZIFFR_DIR="$dir" ZIFFR_RELEASE_BASE="$RELEASE_URL" ZIFFR_COMPOSE_URL="${compose_url:-$RELEASE_URL/compose.yml}" sh "$installer" \
    || die "Ziffr did not start." "Check that Docker has enough memory and disk space, then run: sh dev-stack.sh"
  done_line "Ziffr started"
  done_line "n8n started"
fi

# The jobs of dev-stack.mjs, read once: `docker compose exec` would otherwise swallow the input meant for the job.
jobs=$(dc exec -T app cat /app/docker/dev-stack.mjs < /dev/null 2> "$dir/.err") \
  || { log_errors; die "Ziffr is not running, or it is older than this script." "Start it with: sh dev-stack.sh"; }
log_errors

if [ "$command" = automations ]; then
  for folder in "$@"; do
    load_and_log local "$folder" || die "The automations in $folder could not be loaded." "Check that the folder has *.json files, then run this again."
  done
  exit 0
fi
if [ "$command" = start ]; then
  if summary=$(load_and_log ziffr ""); then
    counts=$(printf '%s' "$summary" | sed -n 's/^[^0-9]*\([0-9][0-9]*\) added[^0-9]*\([0-9][0-9]*\) already there.*/\1 \2/p')
    added=${counts% *} there=${counts#* }
    if [ -z "$counts" ]; then done_line "Ready-made automations are in n8n"
    elif [ "$added" != 0 ]; then
      done_line "$((added + there)) ready-made automations added to n8n"
      lines "" "  They are examples, and none is running yet. To use one, open" \
        "  it in n8n, connect it to your own system, then switch it on" \
        "  with the Publish button. Until then it does nothing." ""
    else done_line "$there ready-made automations in n8n"; fi
  else
    lines "  The ready-made automations could not be loaded. Run" "  sh dev-stack.sh again to retry. The log:" "    $(tilde "$log")"
  fi
fi

# The stack helper, out of the image, so that nothing needs npm. It runs with this machine's Node, else in a container.
logged dc cp app:/app/docker/stack-helper.mjs "$dir/stack-helper.mjs" || die "The stack helper could not be copied." "Run: sh dev-stack.sh"
image=$(app_image)
[ -n "$image" ] || die "The image of Ziffr could not be told, so the stack helper was not set up." "Run: sh dev-stack.sh"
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
  --entrypoint node "$image" /stack-helper.mjs "\$@"
SH
chmod 700 "$dir/stack-helper"

# The key: asked for in step 1 of a first run; on a later run only what is missing, ended, or (finish) was skipped.
expired=""
if has_key && key_dead; then expired=1; lines "  Your assistant's n8n key has ended or was deleted."; fi
if [ -z "$expired" ] && has_key; then
  [ -n "$new_install" ] || key_line
else
  chosen=""
  if interactive; then chosen=$(saved key); fi
  if [ -n "$new_install" ]; then
    [ "$want_key" != yes ] || make_key
    [ "$want_key" = yes ] || skip_line "No key for your assistant. Later: sh dev-stack.sh finish"
  elif [ -z "$expired" ] && [ "$command" = start ] && [ "$chosen" = no ]; then
    skip_line "No key for your assistant. Later: sh dev-stack.sh finish"
  else
    if [ -z "$expired" ] && [ "$chosen" = yes ]; then
      key_days=$(saved days)
      want_key=yes
    elif consent; then want_key=yes
    else want_key=no; fi
    ! interactive || { remember key "$want_key"; remember days "$key_days"; }
    if [ "$want_key" = yes ]; then make_key
    else skip_line "No key made. To be asked again: sh dev-stack.sh finish"; fi
  fi
fi
password=""
given_password=""

# Claude Code, when it was asked for. "finish" asks again where it was skipped.
if [ -z "$new_install" ]; then
  want_claude=""
  if interactive; then want_claude=$(saved claude); else want_claude=${ZIFFR_DEV_ASSISTANT:-no}; fi
  if [ "$want_claude" != yes ] && { [ "$command" = finish ] || [ -z "$want_claude" ]; }; then
    if ask_claude; then want_claude=yes; else want_claude=no; fi
    ! interactive || remember claude "$want_claude"
  fi
fi
connected=""
if [ "$want_claude" = yes ]; then
  if ! command -v claude > /dev/null 2>&1; then
    lines "  Claude Code was not found on this computer. The settings are" "  saved to a file instead."
  elif connect_claude; then connected=1; done_line "Claude Code connected"
  else lines "  Claude Code could not be connected. The settings are saved to" "  a file instead."; fi
fi
(umask 077; say "{\"mcpServers\":{\"ziffr-dev\":{\"type\":\"http\",\"url\":\"$url/mcp\"},\"n8n-dev\":{\"type\":\"http\",\"url\":\"$n8n_public/mcp-server/http\"},\"ziffr-stack\":{\"command\":\"$dir/stack-helper\",\"args\":[\"mcp\"]}}}" > "$dir/assistant-settings.json")
done_line "Assistant settings for others, without a key, saved in:"
say "    $(tilde "$dir/assistant-settings.json")"

# --- Step 3: in the browser --------------------------------------------------------------------------------------------

# Where the person is: "signed in|administrator|somebody is administrator|their first Workspace's id".
progress() {
  printf '%s\n' "select exists(select 1 from auth.users u where lower(u.email) = lower(:'email') and u.last_sign_in_at is not null), exists(select 1 from installation_admins a join profiles p on p.id = a.person_id join auth.users u on u.id = p.auth_user_id where lower(u.email) = lower(:'email')), exists(select 1 from installation_admins), coalesce((select w.id::text from workspaces w join memberships m on m.workspace_id = w.id join profiles p on p.id = m.user_id join auth.users u on u.id = p.auth_user_id where lower(u.email) = lower(:'email') and w.practice_for is null and w.importing_at is null and w.closed_by_admin_at is null order by w.created_at limit 1), '');" \
    | dc exec -T db psql -U postgres -d postgres -X -q -t -A -v "email=$email" 2> /dev/null | tr -d '\r' | head -n 1
}
signed="" admin="" id="" anyadmin=""
look() { # -> the variables above, ticking each step the first time it is seen
  row=$(progress || true)
  case "$row" in *"|"*"|"*"|"*) ;; *) return 0 ;; esac
  anyadmin=${row#*|*|}; anyadmin=${anyadmin%%|*}
  if [ -z "$signed" ] && [ "${row%%|*}" = t ]; then signed=1; done_line "Signed in"; fi
  rest=${row#*|}
  if [ -z "$admin" ] && [ "${rest%%|*}" = t ]; then admin=1; done_line "You are the administrator"; fi
  if [ -z "$id" ] && [ -n "${row##*|}" ]; then id=${row##*|}; done_line "Your Workspace is there"; fi
}
# Somebody else being administrator also ends that part: there is nothing left for this person to type.
finished() { [ -n "$signed" ] && [ -n "$id" ] && { [ -n "$admin" ] || [ "$anyadmin" = t ]; }; }

setup_code() { dc logs --no-color app 2> /dev/null | sed -n 's/.*enter the setup code \([A-Z0-9][A-Z0-9-]*\).*/\1/p' | tail -n 1; }

header 3 "Your turn, in the browser"
look
if finished; then :
else
  lines "A  Sign in to Ziffr" "" "   Open:     $url" "   Enter:    $email"
  if [ -n "$smtp_set" ]; then say "   Get code: from the email Ziffr sends you"
  else
    say "   Get code: $mail_url"
    if [ -n "$domain" ]; then say "             (on the server itself; no mail server is set)"
    else say "             (your test mailbox; no real email is sent)"; fi
  fi
  lines "" "B  Create your first Workspace" "" "   A Workspace is where your numbers, dashboards and people" "   belong together. Ziffr asks for it right after you sign in." ""
  if [ -z "$admin" ] && [ "$anyadmin" != t ]; then
    code=""
    # Not into a pipe or a file, which would keep it.
    if interactive && [ -t 1 ]; then code=$(setup_code); fi
    lines "" "C  Become the administrator" "" \
      "   Every Ziffr has an administrator. They look after its" \
      "   settings in the administration area, such as sign-in, email" \
      "   and who may use it. This step makes you that person. You" \
      "   keep the same sign-in." "" "   Open: $url/installation"
    if [ -n "$code" ]; then
      lines "   Type: $code" "         (your setup code)" \
        "   The code proves that you are the one who installed it."
    else
      lines "   Type your setup code. To read it:" "     cd $(tilde "$dir") && docker compose logs app | grep 'setup code'" \
        "   The code proves that you are the one who installed it."
    fi
    code=""
  fi
  lines ""
  if interactive; then
    opener=""
    if [ "$(uname)" = Darwin ]; then command -v open > /dev/null 2>&1 && opener=open
    else command -v xdg-open > /dev/null 2>&1 && opener=xdg-open; fi
    if [ -n "$opener" ] && [ -z "$domain" ]; then
      if yes_no "Open the first page now?"; then "$opener" "$url" > /dev/null 2>&1 || say "It did not open. Open the address above."; fi
    fi
    lines "" "This window continues by itself when you are done."
    shown=""
    tries=600
    while ! finished && [ "$tries" -gt 0 ]; do
      if [ -z "$signed" ]; then waiting="you to sign in"
      elif [ -z "$id" ]; then waiting="your Workspace"
      else waiting="you to become the administrator"; fi
      [ "$waiting" = "$shown" ] || { say "  ... waiting for $waiting"; shown=$waiting; }
      sleep 3
      tries=$((tries - 1))
      look
    done
    finished || lines "" "Still waiting. When you are done, run: sh dev-stack.sh finish"
  fi
fi
if [ -n "$id" ] && has_key && write_settings "" "$id"; then say "  Your Workspace is connected."
elif [ -z "$id" ]; then say "  No Workspace yet. Once you have one, run: sh dev-stack.sh finish"; fi

# --- A server: n8n's trusted addresses, before any assistant signs in --------------------------------------------------

assistant_step=4
if [ -n "$domain" ]; then
  assistant_step=5
  header 4 "Protect n8n"
  lines "This server is open to the internet, and n8n accepts any" "address until you limit it. Do this before you connect an" "assistant:" "" \
    "1  Open: $n8n_public" "2  Go to Settings, Instance-level MCP" \
    "3  Set Allowed callback URLs to Only trusted URLs" \
    "4  Add your assistant's (Claude Code: http://localhost/callback)" "" \
    "Only approve a request you started."
  if interactive && [ "$(saved trusted)" != yes ]; then
    lines ""
    if yes_no "Is it set?"; then remember trusted yes; done_line "n8n accepts only trusted addresses"
    else lines "  Set it before you connect an assistant. To be asked again:" "  sh dev-stack.sh finish"; fi
  elif [ "$(saved trusted)" = yes ]; then done_line "n8n accepts only trusted addresses"; fi
fi

# --- The assistant -----------------------------------------------------------------------------------------------------

header "$assistant_step" "Your assistant"
if [ -n "$connected" ]; then
  lines "1  Open Claude Code" "2  Type /mcp" "3  Sign in to \"ziffr-dev\" and \"n8n-dev\" and allow access"
elif [ "$want_key" = yes ] || [ "$want_claude" = yes ] || [ -n "$(own_key)" ]; then
  lines "Give your assistant the settings in this file, then sign in" "to \"ziffr-dev\" and \"n8n-dev\" and allow access:" "  $(tilde "$dir/assistant-settings.json")"
else
  skip_line "Skipped. To connect one later: sh dev-stack.sh finish"
fi

lines ""
rule "$heavy"
if finished; then say "$tick All set"; else say "Almost there. When you are done: sh dev-stack.sh finish"; fi
lines "" "  Ziffr         $url" "  n8n           $n8n_public"
[ -n "$smtp_set" ] || say "  Test mailbox  $mail_url"
if [ -n "$connected" ]; then
  lines "" "Try saying to Claude:" "  \"Which ready-made automations are there, and which one fits" "  our CRM?\""
fi
lines "" "Later:" "  sh dev-stack.sh          start again" "  sh dev-stack.sh finish   redo anything you skipped" \
  "  sh dev-stack.sh remove   delete the stack"
[ "$command" != start ] || update_notice
rule "$heavy"
