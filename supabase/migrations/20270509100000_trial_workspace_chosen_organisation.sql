-- A Trial Workspace can be made in an Organisation the person chose (#2105, spec 0086): create_trial_workspace takes an optional
-- p_org. It must be an Organisation the person administers (checked here too, never only in the app); null keeps the rule of
-- #2103 (the oldest they administer, else a new one). Workspaces never move between Organisations, so it is chosen at creation.
-- No demo row is touched.
drop function create_trial_workspace(text, text, int, int);
create function create_trial_workspace(p_person text, p_name text, p_days int, p_max int, p_org uuid default null)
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
  select * into place from trial_workspace_place(p_person, p_max);
  if place.answer <> 'ok' then return place.answer; end if;
  org := coalesce(p_org, organisation_to_join(p_person));
  -- Null when the person administers nothing yet: the trigger then makes the Organisation.
  insert into workspaces (name, trial_ends_at, trial_group, organisation_id)
    values (p_name, coalesce(place.ends_at, now() + make_interval(days => p_days)), place.trial, org)
    returning id into ws;
  insert into memberships (workspace_id, user_id, role) values (ws, p_person, 'owner');
  return 'ok:' || ws::text;
end;
$$;
revoke execute on function create_trial_workspace(text, text, int, int, uuid) from public, anon, authenticated;
grant execute on function create_trial_workspace(text, text, int, int, uuid) to service_role;
