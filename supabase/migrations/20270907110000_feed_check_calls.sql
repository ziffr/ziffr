-- Check my setup (spec 0130, decision 4; GLOSSARY: Feed Check): the limits on how often a person may run the check and on how often
-- they may paste a Feed Key that is not one of the Feed's keys. One row a check let through ('check') or a wrong key answered ('wrong'):
-- a person, a Workspace, a kind and a time, nothing of the Feed, the key or the answer. Deleted with the person and the Workspace.
-- Read and written only by the core through the service role. Adds only; no demo rows are touched.
create table feed_check_calls (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces (id) on delete cascade,
  person_id text not null references profiles (id) on delete cascade,
  kind text not null check (kind in ('check', 'wrong')),
  at timestamptz not null default now()
);
create index feed_check_calls_person on feed_check_calls (person_id, kind, at);
create index feed_check_calls_workspace on feed_check_calls (workspace_id, kind, at);
alter table feed_check_calls enable row level security;
revoke all on feed_check_calls from public, anon, authenticated;
select attach_demo_guard('feed_check_calls');
insert into demo_closed_tables (table_name, reason) values
  ('feed_check_calls', 'The demo has no Feeds, so nobody runs a check there (spec 0130).')
on conflict (table_name) do nothing;

-- Counts the calls of one kind in the last p_window seconds, for one person (p_person given) or the whole Workspace (p_person null). With
-- p_take, a call within the limit is noted and 0 comes back; a call over it is not noted and the seconds until one may come back (at least 1).
-- Without p_take it only asks. The count and the note are one step under a lock.
create function feed_check_admit(p_workspace uuid, p_person text, p_kind text, p_limit integer, p_window integer, p_take boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('feed-check-calls:' || p_workspace::text || ':' || coalesce(p_person, '*') || ':' || p_kind, 0));
  delete from feed_check_calls where id in (select id from feed_check_calls where at < now() - interval '1 day' limit 50);
  select count(*), min(at) into n, oldest from feed_check_calls
    where workspace_id = p_workspace and kind = p_kind and (p_person is null or person_id = p_person) and at > now() - make_interval(secs => p_window);
  if n >= greatest(p_limit, 1) then
    return greatest(1, ceil(extract(epoch from (oldest + make_interval(secs => p_window) - now())))::integer);
  end if;
  if p_take then
    -- Only a person's own call is noted, never a Workspace question.
    if p_person is null then raise exception 'A note names a person'; end if;
    insert into feed_check_calls (workspace_id, person_id, kind) values (p_workspace, p_person, p_kind);
  end if;
  return 0;
end $$;
revoke all on function feed_check_admit(uuid, text, text, integer, integer, boolean) from public, anon, authenticated;
grant execute on function feed_check_admit(uuid, text, text, integer, integer, boolean) to service_role;

-- What erasing a person does with these (spec 0071): their notes go with them.
insert into person_references (table_name, column_name, treatment, erasing) values ('feed_check_calls', 'person_id', 'erased', 'row');
