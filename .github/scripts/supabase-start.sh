#!/usr/bin/env bash
# Starts a CI job's local Supabase: database, API, auth and the test mail server. For CI runners only: it changes a
# kernel setting and removes Supabase's containers between tries. A runner sometimes has one of Supabase's ports taken
# for a moment ("address already in use", "failed programming external connectivity"), so the start is tried again, with
# longer waits. Only the start is tried again, never a test.
set -uo pipefail
[ "${CI:-}" = true ] || { echo "This is for CI runners only." >&2; exit 1; }
# Supabase's ports (554xx) lie in Linux's range for outgoing connections (32768-60999): those get 60000-65535 instead.
sudo sysctl -w net.ipv4.ip_local_port_range="60000 65535" >/dev/null
for try in 1 2 3 4 5; do
  supabase start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,realtime,storage-api,postgres-meta && exit 0
  echo "::warning::The local Supabase did not start (try $try of 5)."
  supabase stop --no-backup || true
  docker ps -aq --filter name=supabase_ | xargs -r docker rm -f >/dev/null || true
  sleep $((try * 10))
done
echo "::error::The local Supabase did not start."
exit 1
