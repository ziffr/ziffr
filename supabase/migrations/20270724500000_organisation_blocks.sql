-- The Organisation Block (spec 0114): an Organisation Admin pauses one person for one Organisation. Not the account-wide block
-- (`person_blocked`, spec 0066): the account, the sign-in, the other Organisations and everything the person made stay as they were,
-- and lifting the block brings it all back. Nothing here is content: a person id, who blocked, when, a short optional note.
create table organisation_blocks (
  organisation_id uuid not null references organisations(id) on delete cascade,
  -- A person id as opaque text, no foreign key (as the Organisation Log): erasing a person keeps the id and takes no name along.
  person_id text not null,
  blocked_by text not null,
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  -- When the person last asked the Admins to look again: at most one such message a day.
  last_asked_at timestamptz,
  primary key (organisation_id, person_id)
);
create index on organisation_blocks (person_id);
alter table organisation_blocks enable row level security;
revoke all on table organisation_blocks from public, anon, authenticated;

insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_blocks', 'person_id', 'kept', null),
  ('organisation_blocks', 'blocked_by', 'kept', null);

-- No demo rows, and no workspace_id: closed to the demo like the Organisation Log, so the classification is complete.
insert into demo_closed_tables (table_name, reason) values
  ('organisation_blocks', 'An Organisation Block belongs to the Organisation, never to the demo.')
on conflict (table_name) do nothing;

-- Whether the person has an Organisation Block for the Organisation.
create function organisation_blocked(p_org uuid, p_person text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from organisation_blocks b where b.organisation_id = p_org and b.person_id = p_person)
$$;

-- The one Workspace-scoped answer: the account is blocked, or the person has an Organisation Block for the Organisation that owns
-- the Workspace (a Workspace's Organisation never changes, spec 0086). Another Organisation's Workspaces are untouched.
create function person_blocked_in(p_person text, p_workspace uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select person_blocked(p_person) or exists (
    select 1 from organisation_blocks b join workspaces w on w.organisation_id = b.organisation_id
    where b.person_id = p_person and w.id = p_workspace)
$$;

-- Only the Organisation Block, for the page that says access is paused: the Organisations that have paused this person.
create function organisation_blocks_of(p_person text) returns table (organisation_id uuid, organisation_name text)
language sql stable security definer set search_path = public as $$
  select o.id, o.name from organisation_blocks b join organisations o on o.id = b.organisation_id where b.person_id = p_person
$$;
revoke execute on function organisation_blocked(uuid, text), person_blocked_in(text, uuid), organisation_blocks_of(text) from public, anon, authenticated;
grant execute on function organisation_blocked(uuid, text), person_blocked_in(text, uuid), organisation_blocks_of(text) to service_role;

-- A blocked person is not counted in the People Allowance or the Guest Allowance (the functions of 20270502100000 and
-- 20270528090000, with one more condition). Unblocking is an addition: the core checks the room.
create or replace function organisation_people_count(p_org uuid) returns int
language sql volatile security definer set search_path = public as $$
  select count(distinct m.user_id)::int from memberships m join workspaces w on w.id = m.workspace_id
  where w.organisation_id = p_org and m.role in ('owner', 'admin', 'member') and people_workspace_org(w.id) is not null
    and not organisation_blocked(p_org, m.user_id)
$$;
create or replace function organisation_guest_count(p_org uuid) returns int
language sql volatile security definer set search_path = public as $$
  select count(distinct m.user_id)::int from memberships m join workspaces w on w.id = m.workspace_id
  where w.organisation_id = p_org and m.role = 'guest' and people_workspace_org(w.id) is not null
    and not organisation_person_counted(p_org, m.user_id)
    and not organisation_blocked(p_org, m.user_id)
$$;

-- Lifts a block in one step: counts the People and Guest Allowance use now, deletes the row, counts again, and raises (so the
-- delete is rolled back) when the lift would put either over its limit and above what it was. A limit of null means unlimited.
-- An advisory lock per Organisation keeps two lifts from checking the same room. True when this call lifted it, false when
-- there was no block.
create function lift_organisation_block(p_org uuid, p_person text, p_people_limit int, p_guest_limit int) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare
  people_before int; guests_before int; people_after int; guests_after int; gone int;
begin
  perform pg_advisory_xact_lock(hashtext('organisation_block:' || p_org::text));
  people_before := organisation_people_count(p_org);
  guests_before := organisation_guest_count(p_org);
  delete from organisation_blocks where organisation_id = p_org and person_id = p_person;
  get diagnostics gone = row_count;
  if gone = 0 then return false; end if;
  people_after := organisation_people_count(p_org);
  guests_after := organisation_guest_count(p_org);
  if p_people_limit is not null and people_after > p_people_limit and people_after > people_before then
    raise exception 'no_room_people';
  end if;
  if p_guest_limit is not null and guests_after > p_guest_limit and guests_after > guests_before then
    raise exception 'no_room_guests';
  end if;
  return true;
end $$;
revoke execute on function lift_organisation_block(uuid, text, int, int) from public, anon, authenticated;
grant execute on function lift_organisation_block(uuid, text, int, int) to service_role;

-- Blocks a person in one step, under the same per-Organisation lock as the lift and the appointment of an Admin below, so two
-- Admins blocking two Owners of one Workspace at once cannot leave it with no Owner who is not blocked, and a block cannot slip
-- past an appointment. It re-counts under the lock: the Workspaces are those of the Organisation except the demo (the set
-- person_blocked_in enforces the block on). Answers 'blocked', 'already', 'admin' (the person is an Organisation Admin),
-- 'none' (the person holds no role there) or 'last:<Workspace name>' (that Workspace would have no Owner who is not blocked).
create function block_organisation_person(p_org uuid, p_person text, p_by text, p_note text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  ws record; others int;
begin
  perform pg_advisory_xact_lock(hashtext('organisation_block:' || p_org::text));
  if exists (select 1 from organisation_admins a where a.organisation_id = p_org and a.person_id = p_person) then return 'admin'; end if;
  if exists (select 1 from organisation_blocks b where b.organisation_id = p_org and b.person_id = p_person) then return 'already'; end if;
  if not exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id
                 where w.organisation_id = p_org and w.id <> 'd3e00000-0000-4000-8000-000000000001' and m.user_id = p_person) then return 'none'; end if;
  for ws in
    select w.id, w.name from memberships m join workspaces w on w.id = m.workspace_id
    where w.organisation_id = p_org and w.id <> 'd3e00000-0000-4000-8000-000000000001' and m.user_id = p_person and m.role = 'owner'
  loop
    select count(*) into others from memberships o
    where o.workspace_id = ws.id and o.role = 'owner' and o.user_id <> p_person and not person_blocked_in(o.user_id, ws.id);
    if others = 0 then return 'last:' || ws.name; end if;
  end loop;
  insert into organisation_blocks (organisation_id, person_id, blocked_by, note) values (p_org, p_person, p_by, p_note);
  return 'blocked';
end $$;
revoke execute on function block_organisation_person(uuid, text, text, text) from public, anon, authenticated;
grant execute on function block_organisation_person(uuid, text, text, text) to service_role;

-- Makes a person an Organisation Admin under the same lock, and refuses one who is blocked. True when they are an Admin after
-- the call, false when refused because of the block.
create function add_organisation_admin_unblocked(p_org uuid, p_person text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('organisation_block:' || p_org::text));
  if exists (select 1 from organisation_blocks b where b.organisation_id = p_org and b.person_id = p_person) then return false; end if;
  insert into organisation_admins (organisation_id, person_id) values (p_org, p_person) on conflict do nothing;
  return true;
end $$;
revoke execute on function add_organisation_admin_unblocked(uuid, text) from public, anon, authenticated;
grant execute on function add_organisation_admin_unblocked(uuid, text) to service_role;
