-- What the demo's seed made, as it made it (spec 0063; GLOSSARY: Practice Workspace): a Practice Workspace copies only these
-- rows. demo_seeded_rows lists the rows of tables that hold words; this records, for every table a Practice Workspace is
-- filled from, a fingerprint of each row when the seed finished. A row added later has none, and a row changed since no
-- longer matches. Fails closed: what is not recorded is not copied.
create table demo_seed_prints (table_name text not null, print text not null, primary key (table_name, print));
alter table demo_seed_prints enable row level security;
revoke all on demo_seed_prints from public, anon, authenticated, service_role;

-- A row's fingerprint. Left out: the columns the system itself writes afterwards (when a row was last touched, the state of
-- the calculation queue) and where a widget sits, which is layout and not content. The time zone is fixed, as a timestamp's text depends on it.
create or replace function demo_seed_print(r jsonb) returns text
language sql immutable set search_path = public as $$
  select md5((r - array['updated_at', 'calculation_queued_at', 'calculation_stopped_at', 'calculation_stop_told_at', 'calculation_stopped_why', 'x', 'y', 'w', 'h'])::text)
$$;
revoke execute on function demo_seed_print(jsonb) from public, anon, authenticated;

-- The tables a Practice Workspace is filled from.
create or replace function demo_copied_tables() returns setof text
language sql immutable set search_path = public as $$
  select unnest(array['metrics', 'observations', 'breakdown_rows', 'series_values', 'tags', 'metric_tags', 'groups', 'group_members',
    'themes', 'decks', 'dashboards', 'widgets', 'shares', 'tokens', 'workflows', 'dashboard_snapshots', 'actions', 'thread_messages'])
$$;
revoke execute on function demo_copied_tables() from public, anon, authenticated;

create or replace function demo_record_seed_prints() returns void
language plpgsql security definer set search_path = public set timezone = 'UTC' as $$
declare t text;
begin
  delete from demo_seed_prints where true;
  for t in select demo_copied_tables() loop
    execute format('insert into demo_seed_prints select %L, demo_seed_print(to_jsonb(r_)) from %I r_ where r_.workspace_id = %L on conflict do nothing',
      t, t, 'd3e00000-0000-4000-8000-000000000001');
  end loop;
end $$;
revoke execute on function demo_record_seed_prints() from public, anon, authenticated, service_role;

-- The demo's rows that are still as the seed made them: {"table": ["key", ...]}, the key being the row's id (for a table
-- without one, its two ids). One answer, so that no row limit of a read can cut it.
create or replace function demo_rows_as_seeded() returns jsonb
language plpgsql security definer set search_path = public set timezone = 'UTC' as $$
declare
  t text;
  keys jsonb;
  out jsonb := '{}'::jsonb;
begin
  for t in select demo_copied_tables() loop
    execute format($q$select coalesce(jsonb_agg(case %L
        when 'metric_tags' then (j ->> 'metric_id') || ':' || (j ->> 'tag_id')
        when 'group_members' then (j ->> 'group_id') || ':' || (j ->> 'user_id')
        else j ->> 'id' end), '[]'::jsonb)
      from (select to_jsonb(r_) as j from %I r_ where r_.workspace_id = %L) x
      where exists (select 1 from demo_seed_prints p where p.table_name = %L and p.print = demo_seed_print(x.j))$q$,
      t, t, 'd3e00000-0000-4000-8000-000000000001', t) into keys;
    out := out || jsonb_build_object(t, keys);
  end loop;
  return out;
end $$;
revoke execute on function demo_rows_as_seeded() from public, anon, authenticated;
grant execute on function demo_rows_as_seeded() to service_role;

-- Recorded when the showcase is turned on, which only prototype_seed_showcase() can do: at the end of the seed, while
-- visits are still refused.
create or replace function demo_state_record_prints() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform demo_record_seed_prints();
  return null;
end $$;
revoke execute on function demo_state_record_prints() from public, anon, authenticated, service_role;
create trigger demo_state_record_prints after update on demo_state for each row
  when (new.showcase_ready and not old.showcase_ready) execute function demo_state_record_prints();

-- On an upgrade the demo is already seeded, with rows that newer seed migrations added since. Where nobody has changed it
-- since its Demo Reset, all of it is the seed's: record it now, and list its rows with the seed's (their words are then
-- kept from visitors too). Where somebody has, nothing is recorded and the next Demo Reset does it: until then no
-- Practice Workspace can be made, rather than one with a visitor's rows.
do $$
declare t text;
begin
  if exists (select 1 from demo_state where showcase_ready and not changed_since_reset) then
    perform demo_record_seed_prints();
    perform set_config('ziffr.demo_seed', 'on', true);
    for t in select distinct table_name from demo_words_columns loop
      execute format('insert into demo_seeded_rows select %L, demo_row_key(%L, to_jsonb(r_)) from %I r_ where r_.workspace_id = %L on conflict do nothing',
        t, t, t, 'd3e00000-0000-4000-8000-000000000001');
    end loop;
    perform set_config('ziffr.demo_seed', 'off', true);
  end if;
end $$;
