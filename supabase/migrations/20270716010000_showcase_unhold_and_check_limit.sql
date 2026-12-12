-- Showcase review follow-ups (spec 0102 ticket 6, spec 0101 ticket 7). Add-only; no demo row (ziffr.demo_seed is not set).
-- 1. An unhold that applies a held Version ends the hold in the same database step that stores the file and queues the apply, so a
--    failure after the queue can never leave the Showcase held with the file queued. The older showcase_reapply stays as it is.
create function showcase_reapply_and_unhold(p_showcase uuid, p_bytes bytea, p_type text, p_digest text, p_workspaces integer, p_by text,
  p_uploads_per_hour integer, p_max_workspaces integer, p_max_total integer, p_builds_per_hour integer,
  p_check_expect boolean default false, p_expect integer default null, p_source jsonb default null, p_provenance text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  job uuid;
begin
  job := showcase_reapply(p_showcase, p_bytes, p_type, p_digest, p_workspaces, p_by, p_uploads_per_hour, p_max_workspaces, p_max_total, p_builds_per_hour, p_check_expect, p_expect, p_source, p_provenance);
  perform showcase_hold_set(p_showcase, false, p_by);
  return job;
end $$;
revoke all on function showcase_reapply_and_unhold(uuid, bytea, text, text, integer, text, integer, integer, integer, integer, boolean, integer, jsonb, text) from public, anon, authenticated;
grant execute on function showcase_reapply_and_unhold(uuid, bytea, text, text, integer, text, integer, integer, integer, integer, boolean, integer, jsonb, text) to service_role;

-- 2. Checks of a file a signed-in person made on the Partner upload page (GLOSSARY: Showcase File), for a limit an hour per person: the
--    page has no Showcase Key, so the per-key limit does not reach it. One row a check let through: a person id and a time, nothing of
--    the file. Deleted with the person. Read and written only by the core through the service role.
create table showcase_check_calls (
  id bigint generated always as identity primary key,
  person_id text not null references profiles (id) on delete cascade,
  at timestamptz not null default now()
);
create index showcase_check_calls_person on showcase_check_calls (person_id, at);
alter table showcase_check_calls enable row level security;
revoke all on showcase_check_calls from public, anon, authenticated;

-- Lets one check through when the person has made fewer than p_limit in the last hour; otherwise says how many seconds to wait. The count
-- and the note are one step under a lock per person; a refused check is not noted. Old notes go, a small batch of everyone's too.
create function showcase_check_admit(p_person text, p_limit integer) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('showcase-check-calls:' || p_person, 0));
  delete from showcase_check_calls where person_id = p_person and at < now() - interval '1 hour';
  delete from showcase_check_calls where id in (select id from showcase_check_calls where at < now() - interval '2 hours' limit 50);
  select count(*), min(at) into n, oldest from showcase_check_calls where person_id = p_person;
  if n >= greatest(p_limit, 1) then
    return greatest(1, ceil(extract(epoch from (oldest + interval '1 hour' - now())))::integer);
  end if;
  insert into showcase_check_calls (person_id) values (p_person);
  return 0;
end $$;
revoke all on function showcase_check_admit(text, integer) from public, anon, authenticated;
grant execute on function showcase_check_admit(text, integer) to service_role;

-- What erasing a person does with these (spec 0071): their check notes go with them (NOT NULL: the row is erased).
insert into person_references (table_name, column_name, treatment, erasing) values ('showcase_check_calls', 'person_id', 'erased', 'row');
