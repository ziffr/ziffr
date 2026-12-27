#!/usr/bin/env bash
# The upgrade test (#602): an Installation that runs the newest release already holds the demo Workspace and a trial
# Workspace, and updates by `supabase db push` (docker/migrate.mjs). CI applies all migrations to an empty database and
# seeds the demo afterwards, so a migration that writes into demo rows without `ziffr.demo_seed` passed there and
# failed on every real Installation (#601). This script starts a clean local Supabase on the newest release's
# migrations and demo seed, adds a trial Workspace, then pushes this branch's migrations the way the image does.
# Any error fails it. Own stack: the project in a temp folder, ports <prefix>xx (UPGRADE_PORT_PREFIX, default 554 as
# in supabase/config.toml; use another prefix when a local stack already runs). Needs Docker and the Supabase CLI.
set -euo pipefail
cd "$(dirname "$0")/.."
repo=$(pwd)

# Ports the stack publishes (supabase/config.toml, written for the default prefix 554). A prefix is free when none of
# them answers on localhost; a try that fails to start picks another one (#2883: a taken port failed every try).
ports=$(grep -oE '554[0-9]{2}' supabase/config.toml | sort -u)
port_busy() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }
prefix_free() { local p; for p in $ports; do if port_busy "${1}${p#554}"; then return 1; fi; done; return 0; }
# The first free prefix among the arguments (the first one when none is free).
pick_prefix() { local c; for c in "$@"; do if prefix_free "$c"; then echo "$c"; return 0; fi; done; echo "$1"; }
# Below 600 so the ports stay outside the runner's ephemeral range (CI moves that to 60000+).
candidates="${UPGRADE_PORT_PREFIX:-554} 554 555 556 557 558 559 574 584 594"
if [ "${1:-}" = "--pick-prefix" ]; then shift; pick_prefix "$@"; exit 0; fi  # for the test of the picker
prefix=$(pick_prefix $candidates)
tag=$(git tag --list 'v[0-9]*' --merged HEAD | sort -V | tail -1)
[ -n "$tag" ] || { echo "No release tag in this checkout (CI: fetch tags and history)."; exit 1; }
echo "Upgrading from $tag to $(git rev-parse --short HEAD)"

# True when the newest release already contains this migration file. Assertions about what ONE migration does to
# existing rows only mean something while the release does not have it yet (else it ran before the test data existed).
migration_in_release() { git cat-file -e "$tag:supabase/migrations/$1" 2>/dev/null; }
# Release-specific assertions below name their migration; remove each one once a release contains it for good.
setup_guide_migration=20270126120000_setup_guide.sql

work=$(mktemp -d)
stack() { supabase "$@" --workdir "$work"; }
cleanup() { stack stop --no-backup >/dev/null 2>&1 || true; rm -rf "$work"; }
trap cleanup EXIT

# The release's own migrations and seed, with this branch's config (ports, services) under the chosen prefix.
mkdir -p "$work/supabase"
git archive "$tag" supabase/migrations supabase/seed.sql | tar -x -C "$work"
cp -R supabase/templates "$work/supabase/templates"  # the config names them
write_config() {
  project="ziffr-upgrade-$prefix"
  sed -e "s/554/$prefix/g" -e "s/^project_id = \"[^\"]*\"/project_id = \"$project\"/" supabase/config.toml > "$work/supabase/config.toml"
}
write_config

# A runner sometimes has one of Supabase's ports taken, for a moment or for good: try again on free ports.
started=false
for try in 1 2 3 4 5; do
  if stack start -x studio,imgproxy,edge-runtime,logflare,vector,supavisor,realtime,storage-api,postgres-meta; then started=true; break; fi
  # What a failed start leaves of this stack is removed, so the next try finds its ports free.
  stack stop --no-backup || true
  docker ps -aq --filter "name=_$project" | xargs -r docker rm -f >/dev/null || true
  sleep $((try * 10))
  # The next try uses a prefix whose ports are free now, with its own project name.
  prefix=$(pick_prefix $candidates)
  write_config
done
$started || { echo "The local Supabase did not start."; exit 1; }

psql() { docker exec -i "supabase_db_$project" psql -U postgres -v ON_ERROR_STOP=1 "$@"; }

echo "== The release's database: demo seeded by its seed.sql, a trial Workspace as the app makes it"
[ "$(psql -tA -c "select count(*) from workspaces where id = 'd3e00000-0000-4000-8000-000000000001'")" = 1 ] \
  || { echo "The release's seed did not make the demo Workspace."; exit 1; }
psql -q <<'SQL'
insert into profiles (id, name, role, color, slack_handle, email)
  values ('upgrade-test', 'Upgrade Test', 'Founder', '#336699', 'upgrade-test', 'upgrade-test@invalid.test');
select create_trial_workspace('upgrade-test', 'Upgrade Test', 14, 100);
-- The trial had opened the Trial Guide (spec 0052 moves its state into setup_guides).
update workspaces set trial_guide_step = 'connect' where id <> 'd3e00000-0000-4000-8000-000000000001' and trial_ends_at is not null;
-- Feed data as an Installation holds it (spec 0110): Metrics under each Submission Rule, several values to a period.
insert into metrics (slug, name, owner_id, workspace_id, unit, format, decimals, period, submission_rule, polarity, sources)
  select 'upgrade-' || r, 'Upgrade ' || r, 'upgrade-test', w.id, '', 'number', 0, 'month', r, 'higher', array['web_form']
    from workspaces w, unnest(array['overwrite', 'add', 'reject', 'keep_both']) r where w.trial_ends_at is not null;
insert into observations (metric_id, period_start, value, source, submitter_id, workspace_id)
  select m.id, d, 10 + n, 'web_form', 'upgrade-test', m.workspace_id
    from metrics m, generate_series(0, 1) n, lateral (select date '2026-01-01' + n * interval '1 month') p(d) where m.slug like 'upgrade-%';
SQL

echo "== This branch's migrations on top, as the image's migrate step applies them"
db_url="postgresql://postgres:postgres@127.0.0.1:${prefix}22/postgres"
rm -rf "$work/supabase/migrations" && mkdir "$work/supabase/migrations"
cp "$repo"/supabase/migrations/* "$work/supabase/migrations/"

# Release-specific: an Installation that ran main between releases (a Workspace holding demo data, a kit installed from a
# partner) before partner management moved out. Remove once the release has the migration.
partner_migration=20271231700000_partner_side_out.sql
partner_check=false
if ! migration_in_release "$partner_migration"; then
  partner_check=true
  mv "$work/supabase/migrations/$partner_migration" "$work/$partner_migration"
  later=$(cd "$work/supabase/migrations" && ls | awk -v m="$partner_migration" '$0 > m')
  [ -z "$later" ] || { mkdir "$work/later" && (cd "$work/supabase/migrations" && mv $later "$work/later/"); }
  (cd "$work" && SUPABASE_TELEMETRY_DISABLED=1 supabase db push --db-url "$db_url" --include-all --yes)
  psql -q <<'SQL'
update workspaces set kit_demo_data_at = now(), hold_testers = '{upgrade-test}' where trial_ends_at is not null;
insert into series_values (metric_id, kind, period_start, value, made_up)
  select id, 'target', '2026-03-01', 1, true from metrics where slug = 'upgrade-add';
insert into series_values (metric_id, kind, period_start, value)
  select id, 'target', '2026-04-01', 2 from metrics where slug = 'upgrade-add';
insert into pack_installs (workspace_id, pack_id, version, license, source, manifest, from_partner)
  select id, 'acme/upgrade', '1.0.0', 'MIT', 'upload', '{}', true from workspaces where trial_ends_at is not null;
-- A Practice Workspace that held demo data: it cannot turn a hold off, so it gets none.
insert into workspaces (name, practice_for, kit_demo_data_at) values ('Upgrade Practice', 'upgrade-test', now());
-- A dashboard with a Snapshot and a frozen View Link marked as demo data, and one of each without the mark.
insert into dashboards (name, owner_id, workspace_id)
  select 'upgrade-frozen', 'upgrade-test', id from workspaces where trial_ends_at is not null;
insert into dashboard_snapshots (id, dashboard_id, period_kind, period_start, period_end, label, taken_by, frozen)
  select nextval('dashboard_snapshots_id_seq'), d.id, 'month', m.start, m.start + 27, m.label, 'upgrade-test', m.frozen
    from dashboards d, (values (date '2026-01-01', 'made-up', '{"demoData": true}'::jsonb), (date '2026-02-01', 'real', '{}'::jsonb)) m(start, label, frozen)
    where d.name = 'upgrade-frozen';
insert into view_links (token_hash, object_type, object_id, workspace_id, created_by, label, expires_at, frozen)
  select l.hash, 'dashboard', d.id, d.workspace_id, 'upgrade-test', l.label, date '2030-01-01', l.frozen
    from dashboards d, (values (repeat('a', 64), 'made-up', '{"demoData": true}'::jsonb), (repeat('b', 64), 'real', '{}'::jsonb)) l(hash, label, frozen)
    where d.name = 'upgrade-frozen';
-- Condensed Values made before condensing refused made-up values: one still holding a made-up original, one real.
insert into observations (workspace_id, metric_id, period_start, value, source, made_up)
  select workspace_id, id, d.day, 1, 'api', d.fake from metrics, (values (date '2020-01-01', true), (date '2020-02-01', false)) d(day, fake)
    where slug = 'upgrade-add';
insert into condensed_values (id, workspace_id, metric_id, period_start, period_end, span, held, of, payload)
  select gen_random_uuid(), workspace_id, id, d.day, d.last, 'month', 1, 1, '{}' from metrics,
    (values (date '2020-01-01', date '2020-01-31'), (date '2020-02-01', date '2020-02-29')) d(day, last)
    where slug = 'upgrade-add';
SQL
  mv "$work/$partner_migration" "$work/supabase/migrations/"
  [ -z "$later" ] || mv "$work"/later/* "$work/supabase/migrations/"
fi
(cd "$work" && SUPABASE_TELEMETRY_DISABLED=1 supabase db push --db-url "$db_url" --include-all --yes)

echo "== The Trial Guide's state moved into the Setup Guide's tables, and the demo holds none"
# Release-specific (spec 0052): remove this check once the release has the migration (v0.16.0 does).
if migration_in_release "$setup_guide_migration"; then
  echo "skipped: the last release already has $setup_guide_migration"
else
  [ "$(psql -tA -c "select count(*) from setup_guides g join workspaces w on w.id = g.workspace_id where w.trial_guide_step = 'connect' and g.starting_point = 'scratch'")" = 1 ] \
    || { echo "The trial's Trial Guide was not moved into setup_guides."; exit 1; }
fi
[ "$(psql -tA -c "select count(*) from setup_guides where workspace_id = 'd3e00000-0000-4000-8000-000000000001'")" = 0 ] \
  || { echo "The demo Workspace must never have a Setup Guide."; exit 1; }

echo "== Every stored value became a Raw Record, and the Submission Rules became In-period Aggregations (spec 0110)"
# Release-specific: remove once the release has the migration.
if migration_in_release "20270715000000_raw_records.sql"; then
  echo "skipped: the last release already has the raw records migration"
else
  [ "$(psql -tA -c "select count(*) from observations o where not exists (select 1 from raw_records r where r.observation_id = o.id and r.value is not distinct from o.value and r.value_sealed is not distinct from o.value_sealed and r.metric_id = o.metric_id and r.period_start = o.period_start and r.state = 'live')")" = 0 ] \
    || { echo "A value has no Raw Record that matches it."; exit 1; }
  [ "$(psql -tA -c "select count(*) from raw_records r where not exists (select 1 from observations o where o.id = r.observation_id)")" = 0 ] \
    || { echo "A Raw Record has no value it came from."; exit 1; }
  [ "$(psql -tA -c "select count(*) from metrics where slug like 'upgrade-%' and in_period_aggregation is distinct from case submission_rule when 'add' then 'sum' when 'reject' then 'first' else 'last' end")" = 0 ] \
    || { echo "A Submission Rule was not mapped to its In-period Aggregation."; exit 1; }
  [ "$(psql -tA -c "select count(*) from metrics where slug like 'upgrade-%'")" = 4 ] || { echo "The seeded Feed Metrics are missing."; exit 1; }
fi

if $partner_check; then
  echo "== A filled Workspace stays held, its made-up targets are gone, and a partner's kit keeps its origin"
  [ "$(psql -tA -c "select count(*) from workspaces where trial_ends_at is not null and hold_sending and hold_testers = '{}'")" = 1 ] \
    || { echo "The Workspace that held demo data is not held."; exit 1; }
  [ "$(psql -tA -c "select string_agg(value::int::text, ',') from series_values v join metrics m on m.id = v.metric_id where m.slug = 'upgrade-add'")" = 2 ] \
    || { echo "Made-up targets were not removed, or a real one was."; exit 1; }
  [ "$(psql -tA -c "select count(*) from pack_installs where pack_id = 'acme/upgrade' and from_partner")" = 1 ] \
    || { echo "The partner's kit lost its origin."; exit 1; }
  [ "$(psql -tA -c "select hold_sending from workspaces where name = 'Upgrade Practice'")" = f ] \
    || { echo "A Practice Workspace was held."; exit 1; }
  [ "$(psql -tA -c "select string_agg(label, ',') from dashboard_snapshots where label in ('made-up', 'real')")" = real ] \
    || { echo "The Snapshot of made-up numbers was not removed, or a real one was."; exit 1; }
  [ "$(psql -tA -c "select string_agg(label || ':' || (revoked_at is not null)::text, ',' order by label) from view_links where label in ('made-up', 'real')")" = "made-up:true,real:false" ] \
    || { echo "The View Link to made-up numbers was not revoked, or a real one was."; exit 1; }
  [ "$(psql -tA -c "select string_agg(c.period_start::text, ',') from condensed_values c join metrics m on m.id = c.metric_id where m.slug = 'upgrade-add'")" = 2020-02-01 ] \
    || { echo "A Condensed Value with made-up originals was not removed, or a real one was."; exit 1; }
fi

echo "Upgrade test passed: $tag -> $(git rev-parse --short HEAD)."
