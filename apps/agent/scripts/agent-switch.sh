#!/bin/sh
# On/off switch of the Sales Agent (spec 0099): `agent-switch.sh on|off|status`. The service looks for the file OFF on every request, so
# no restart is needed. Off: the chat button disappears from the website and the service answers 503 to chat, lead and session.
# The daily lead digest keeps running. Where it runs:
#   inside the container (on the server):  docker compose exec agent sh scripts/agent-switch.sh off
#   on the host, against the data volume:  SWITCH_FILE=/var/lib/docker/volumes/<project>_agent-data/_data/OFF apps/agent/scripts/agent-switch.sh status
# SWITCH_FILE defaults to /data/OFF (the container's volume).
set -eu
f="${SWITCH_FILE:-/data/OFF}"
case "${1:-}" in
  off) touch "$f" ;;
  on) rm -f "$f" ;;
  status) ;;
  *) echo "usage: agent-switch.sh on|off|status" >&2; exit 2 ;;
esac
if [ -e "$f" ]; then echo "Sales Agent chat: OFF ($f)"; else echo "Sales Agent chat: ON"; fi
