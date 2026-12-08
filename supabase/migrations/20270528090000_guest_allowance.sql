-- Guest Allowance (ADR 0020; GLOSSARY: Guest Allowance, People Allowance, Guest). The most Guests an Organisation may hold: each
-- distinct person who is a Guest of a counted Workspace of it and is not an Owner, Admin or Member of a counted one (they are in
-- the People Allowance then). "Counted Workspace" is people_workspace_org, as for the People Allowance; invitations not yet
-- accepted and Contacts are not counted. The stored copy of the resolved Feature Access key `guests` is one nullable column on
-- organisations; null is no limit. No backfill: an app before this migration refused every push naming `guests`.
alter table organisations add column guest_allowance integer check (guest_allowance is null or guest_allowance between 0 and 1000000000);

-- Volatile on purpose, as the People Allowance's functions: the guard must see what committed while it waited for the lock.
create function organisation_guest_count(p_org uuid) returns int
language sql volatile security definer set search_path = public as $$
  select count(distinct m.user_id)::int from memberships m join workspaces w on w.id = m.workspace_id
  where w.organisation_id = p_org and m.role = 'guest' and people_workspace_org(w.id) is not null
    and not organisation_person_counted(p_org, m.user_id)
$$;

-- Whether a person is a Guest of a counted Workspace of the Organisation other than p_besides.
create function organisation_guest_of(p_org uuid, p_person text, p_besides uuid default null) returns boolean
language sql volatile security definer set search_path = public as $$
  select exists (
    select 1 from memberships m join workspaces w on w.id = m.workspace_id
    where w.organisation_id = p_org and m.user_id = p_person and m.role = 'guest'
      and (p_besides is null or w.id <> p_besides) and people_workspace_org(w.id) is not null)
$$;

-- The same by the address an invitation is for. With p_inviter, only Workspaces the inviter is in: the answer never tells about
-- Workspaces the inviter cannot see.
create function organisation_email_guest(p_org uuid, p_email text, p_inviter text default null) returns boolean
language sql volatile security definer set search_path = public as $$
  select exists (
    select 1 from memberships m join workspaces w on w.id = m.workspace_id join profiles p on p.id = m.user_id
    where w.organisation_id = p_org and lower(p.email) = lower(p_email) and m.role = 'guest' and people_workspace_org(w.id) is not null
      and (p_inviter is null or exists (select 1 from memberships i where i.workspace_id = m.workspace_id and i.user_id = p_inviter)))
$$;

revoke execute on function organisation_guest_count(uuid), organisation_guest_of(uuid, text, uuid), organisation_email_guest(uuid, text, text) from public, anon, authenticated;
grant execute on function organisation_guest_count(uuid), organisation_guest_of(uuid, text, uuid), organisation_email_guest(uuid, text, text) to service_role;

-- The guard: a person who becomes a Guest of a counted Workspace (inserted as one, or their role changes to Guest) is refused with
-- ZF454 when that makes one Guest more than the Organisation may hold. Locked as the People Allowance's guard (only when limited,
-- `for no key update`), and every question is asked after the lock.
create function memberships_within_guest_allowance() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_allowance int; v_count int;
begin
  if new.role <> 'guest' then return null; end if;
  if tg_op = 'UPDATE' and old.role = 'guest' then return null; end if;
  v_org := people_workspace_org(new.workspace_id);
  if v_org is null then return null; end if;
  select guest_allowance into v_allowance from organisations where id = v_org;
  if v_allowance is null then return null; end if;
  select guest_allowance into v_allowance from organisations where id = v_org for no key update;
  if v_allowance is null then return null; end if;
  -- An Owner, Admin or Member elsewhere in the Organisation is counted there, not here.
  if organisation_person_counted(v_org, new.user_id) then return null; end if;
  -- A new membership of someone already a Guest elsewhere takes no further place. Not for a role change: whoever was an Owner,
  -- Admin or Member until now was not counted as a Guest, whatever else they were.
  if tg_op = 'INSERT' and organisation_guest_of(v_org, new.user_id, new.workspace_id) then return null; end if;
  v_count := organisation_guest_count(v_org);
  if v_count > v_allowance then
    raise exception using errcode = 'ZF454', message = 'guest_allowance', detail = (v_count - 1)::text || '/' || v_allowance::text;
  end if;
  return null;
end $$;
revoke execute on function memberships_within_guest_allowance() from public, anon, authenticated;
create trigger memberships_within_guest_allowance after insert or update of role on memberships
  for each row execute function memberships_within_guest_allowance();
