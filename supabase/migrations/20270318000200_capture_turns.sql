-- Limits on values sent without being asked (spec 0077, "Security", ticket #1550; GLOSSARY: Quick add). Add-only.
-- One row for each message, or choice made, that a way in took from a person: which Workspace, who, which way and
-- when, and none of its words. Written and read by the core only (service role, packages/core/src/capture-limit.ts):
-- Row Level Security is on with no policy, and no browser role has a grant. A row goes with the person's next turn two
-- days later, with the person row and with the Workspace; a Workspace Export holds none.
create table capture_turns (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  way text not null check (way in ('slack', 'telegram', 'teams', 'mail', 'web_form')),
  at timestamptz not null default now()
);
create index capture_turns_own on capture_turns (workspace_id, person_id, way, at desc);
create index capture_turns_person on capture_turns (person_id);

alter table capture_turns enable row level security;
revoke all on table capture_turns from public, anon, authenticated;
grant select, insert, delete on table capture_turns to service_role;
-- The demo's guard refuses a visitor's write, as on every table that has a workspace_id.
select attach_demo_guard('public.capture_turns');
insert into demo_closed_tables (table_name, reason) values
  ('capture_turns', 'Quick add is off in the demo (spec 0077).')
on conflict (table_name) do nothing;

-- Erasing a person (spec 0071) deletes their rows.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('capture_turns', 'person_id', 'erased', 'row');

-- Takes one turn if the person has one left on this way, in this Workspace, within the last minute and the last day.
-- One claim for a person and way runs at a time, so each sees those before it.
create function claim_capture_turn(p_workspace uuid, p_person text, p_way text, p_per_minute int, p_per_day int) returns boolean
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-capture-turn:' || p_workspace || ':' || p_person || ':' || p_way));
  delete from capture_turns where workspace_id = p_workspace and person_id = p_person and way = p_way and at < now() - interval '2 days';
  if (select count(*) from capture_turns where workspace_id = p_workspace and person_id = p_person and way = p_way and at > now() - interval '1 minute') >= p_per_minute
    or (select count(*) from capture_turns where workspace_id = p_workspace and person_id = p_person and way = p_way and at > now() - interval '1 day') >= p_per_day then
    return false;
  end if;
  insert into capture_turns (workspace_id, person_id, way) values (p_workspace, p_person, p_way);
  return true;
end $$;
revoke all on function claim_capture_turn(uuid, text, text, int, int) from public, anon, authenticated;
grant execute on function claim_capture_turn(uuid, text, text, int, int) to service_role;
