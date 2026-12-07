-- Where trials are kept (GLOSSARY: Trial Workspace, Workspace Allowance): an Organisation that is not paying cannot start
-- more Workspaces than it can keep, and an ended trial there is no room for is held: closed to the outside, never
-- deleted. No demo row is touched.

-- When the trial was held. It goes when the trial's day changes (kept, paid for, extended or cancelled).
alter table workspaces add column trial_held_at timestamptz;
create function workspaces_trial_unhold() returns trigger language plpgsql set search_path = public as $$
begin
  if new.trial_ends_at is distinct from old.trial_ends_at then new.trial_held_at := null; end if;
  return new;
end $$;
revoke execute on function workspaces_trial_unhold() from public, anon, authenticated;
create trigger workspaces_trial_unhold before update of trial_ends_at on workspaces
  for each row execute function workspaces_trial_unhold();

-- The Workspaces an Organisation holds or will hold: the counted ones, and the trials that may still become one.
create function organisation_started_count(p_org uuid) returns int
language sql volatile security definer set search_path = public as $$
  select organisation_workspace_count(p_org) + (select count(*)::int from workspaces w
    where w.organisation_id = p_org and w.trial_ends_at is not null and w.trial_closed_at is null
      and w.closed_because is null and w.practice_for is null)
$$;
revoke execute on function organisation_started_count(uuid) from public, anon, authenticated;
grant execute on function organisation_started_count(uuid) to service_role;

-- As before (20270509100000), and refused when the Organisation has started p_allowance Workspaces already; checked under
-- the same lock, so two at once cannot both pass. Null is no such limit.
drop function create_trial_workspace(text, text, int, int, uuid);
create function create_trial_workspace(p_person text, p_name text, p_days int, p_max int, p_org uuid default null, p_allowance int default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  place record;
  org uuid;
begin
  if p_days is null or p_max is null or p_days < 1 or p_days > 30 or p_max < 1 then raise exception 'trial settings out of range'; end if;
  if p_org is not null and not exists (select 1 from organisation_admins a where a.organisation_id = p_org and a.person_id = p_person) then
    raise exception 'not an Organisation Admin of that Organisation';
  end if;
  perform pg_advisory_xact_lock(hashtext('ziffr-trial-workspaces'));
  org := coalesce(p_org, organisation_to_join(p_person));
  if p_allowance is not null and org is not null and organisation_started_count(org) >= p_allowance then return 'allowance'; end if;
  select * into place from trial_workspace_place(p_person, p_max);
  if place.answer <> 'ok' then return place.answer; end if;
  -- Null when the person administers nothing yet: the trigger then makes the Organisation.
  insert into workspaces (name, trial_ends_at, trial_group, organisation_id)
    values (p_name, coalesce(place.ends_at, now() + make_interval(days => p_days)), place.trial, org)
    returning id into ws;
  insert into memberships (workspace_id, user_id, role) values (ws, p_person, 'owner');
  return 'ok:' || ws::text;
end;
$$;
revoke execute on function create_trial_workspace(text, text, int, int, uuid, int) from public, anon, authenticated;
grant execute on function create_trial_workspace(text, text, int, int, uuid, int) to service_role;
