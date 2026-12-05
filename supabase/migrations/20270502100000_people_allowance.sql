-- People Allowance (spec 0087 ticket 1c, D9/A4; GLOSSARY: People Allowance, Organisation, Guest, Trial Workspace, Practice Workspace).
-- The most people an Organisation may hold: each distinct person who is an Owner, Admin or Member of a counted Workspace of it
-- (a person in three Workspaces is one person). Not counted: Guests, invitations not yet accepted, and the demo, Practice, Trial and
-- cancelled Workspaces (the same "counted Workspace" as the Workspace Allowance). The stored copy of the resolved Feature Access key
-- `people` is one nullable column on organisations (no new table, so no new route between memberships and workspaces for PostgREST).
-- null is no limit, which every Organisation has until ticket 8: nothing here refuses anything yet. A pushed -1 (no limit) never
-- reaches this column; the core turns it into null. 0 means nobody may be added.
alter table organisations add column people_allowance integer check (people_allowance is null or people_allowance between 0 and 1000000000);

-- Backfill from what Ziffr Cloud already pushed for the Organisation (a live override, else its Size); anything that is not a whole
-- number from 0 to 1,000,000,000 (a pushed -1, no limit) stays null instead of aborting the migration.
update organisations o set people_allowance = case when v.n_text ~ '^[0-9]{1,10}$' and v.n_text::bigint between 0 and 1000000000 then v.n_text::integer end
from (
  select o2.id,
    (case when jsonb_typeof(coalesce(
        (select ov.value from feature_access_organisation_overrides ov where ov.organisation_id = o2.id and ov.key = 'people' and (ov.ends_at is null or ov.ends_at > now())),
        (select s.value from feature_access_organisations fo join feature_access_sizes s on s.size = fo.size and s.key = 'people' where fo.organisation_id = o2.id))) = 'number'
      then coalesce(
        (select ov.value from feature_access_organisation_overrides ov where ov.organisation_id = o2.id and ov.key = 'people' and (ov.ends_at is null or ov.ends_at > now())),
        (select s.value from feature_access_organisations fo join feature_access_sizes s on s.size = fo.size and s.key = 'people' where fo.organisation_id = o2.id))
      #>> '{}' end) as n_text
  from organisations o2
) v
where o.id = v.id and v.n_text is not null and not o.implicit;

-- Volatile on purpose (as organisation_workspace_count): a stable function reads the snapshot of the calling statement, which misses
-- the row the guard is checking and anything committed while it waited for the lock.

-- The Organisation a Workspace's people count towards: its Organisation when the Workspace is a counted one, else null.
create function people_workspace_org(p_workspace uuid) returns uuid
language sql volatile security definer set search_path = public as $$
  select w.organisation_id from workspaces w
  where w.id = p_workspace and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and w.trial_ends_at is null and w.practice_for is null and w.closed_because is null
$$;

-- How many distinct people an Organisation holds (Owners, Admins and Members of its counted Workspaces).
create function organisation_people_count(p_org uuid) returns int
language sql volatile security definer set search_path = public as $$
  select count(distinct m.user_id)::int from memberships m join workspaces w on w.id = m.workspace_id
  where w.organisation_id = p_org and m.role in ('owner', 'admin', 'member') and people_workspace_org(w.id) is not null
$$;

-- Whether a person is already counted in the Organisation, in a Workspace other than p_besides (the one being joined): adding them
-- there takes no further place.
create function organisation_person_counted(p_org uuid, p_person text, p_besides uuid default null) returns boolean
language sql volatile security definer set search_path = public as $$
  select exists (
    select 1 from memberships m join workspaces w on w.id = m.workspace_id
    where w.organisation_id = p_org and m.user_id = p_person and m.role in ('owner', 'admin', 'member')
      and (p_besides is null or w.id <> p_besides) and people_workspace_org(w.id) is not null)
$$;

-- The same by the address an invitation is for (no person yet): an account with that address already counted in the Organisation.
-- With p_inviter, only people sharing a Workspace with the inviter count: the answer never tells about Workspaces the inviter cannot see.
create function organisation_email_counted(p_org uuid, p_email text, p_inviter text default null) returns boolean
language sql volatile security definer set search_path = public as $$
  select exists (
    select 1 from memberships m join workspaces w on w.id = m.workspace_id join profiles p on p.id = m.user_id
    where w.organisation_id = p_org and lower(p.email) = lower(p_email) and m.role in ('owner', 'admin', 'member') and people_workspace_org(w.id) is not null
      and (p_inviter is null or exists (select 1 from memberships i where i.workspace_id = m.workspace_id and i.user_id = p_inviter)))
$$;

revoke execute on function people_workspace_org(uuid), organisation_people_count(uuid), organisation_person_counted(uuid, text, uuid), organisation_email_counted(uuid, text, text) from public, anon, authenticated;
grant execute on function people_workspace_org(uuid), organisation_people_count(uuid), organisation_person_counted(uuid, text, uuid), organisation_email_counted(uuid, text, text) to service_role;

-- The guard (A4): a person who becomes an Owner, Admin or Member of a counted Workspace (a membership is inserted, or a Guest's role
-- changes) is refused with ZF453 when the Organisation already holds its allowance and the person is new to it. Read without a lock
-- first and returned on null before any lock: every membership insert already holds a key-share lock on its Workspace, and the common
-- case (no limit) must never queue. Only a limited Organisation is locked, with `for no key update` (never `for update` first, which
-- deadlocks against the foreign keys' share locks); the lock order, Workspace then Organisation, is that of the other guards.
create function memberships_within_people_allowance() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_allowance int; v_count int;
begin
  if new.role not in ('owner', 'admin', 'member') then return null; end if;
  if tg_op = 'UPDATE' and old.role in ('owner', 'admin', 'member') then return null; end if;
  v_org := people_workspace_org(new.workspace_id);
  if v_org is null then return null; end if;
  select people_allowance into v_allowance from organisations where id = v_org;
  if v_allowance is null then return null; end if;
  select people_allowance into v_allowance from organisations where id = v_org for no key update;
  if v_allowance is null then return null; end if;
  -- Already counted through another Workspace of the Organisation: no further place, even when it is over its allowance.
  if organisation_person_counted(v_org, new.user_id, new.workspace_id) then return null; end if;
  v_count := organisation_people_count(v_org);
  if v_count > v_allowance then
    raise exception using errcode = 'ZF453', message = 'people_allowance', detail = (v_count - 1)::text || '/' || v_allowance::text;
  end if;
  return null;
end $$;
revoke execute on function memberships_within_people_allowance() from public, anon, authenticated;
create trigger memberships_within_people_allowance after insert or update of role on memberships
  for each row execute function memberships_within_people_allowance();
