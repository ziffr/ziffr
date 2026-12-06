-- A new Workspace made by a person who already owns one joins that Organisation (#2103, spec 0086). Workspaces never move
-- between Organisations, so it is chosen at creation. Hosted only; the demo Workspace and Practice Workspaces do not count;
-- being only a Member or Guest elsewhere counts for nothing. No Workspace is moved by this migration.
create function organisation_to_join(p_person text) returns uuid
language sql stable security definer set search_path = public as $$
  select w.organisation_id from workspaces w
  join memberships m on m.workspace_id = w.id and m.user_id = p_person and m.role = 'owner'
  where installation_hosted()
    and w.id <> 'd3e00000-0000-4000-8000-000000000001'
    and w.practice_for is null
    and w.organisation_id is not null
  order by w.created_at, w.id
  limit 1;
$$;
revoke execute on function organisation_to_join(text) from public, anon, authenticated;
grant execute on function organisation_to_join(text) to service_role;

create or replace function create_trial_workspace(p_person text, p_name text, p_days int, p_max int)
returns text language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  place record;
begin
  if p_days is null or p_max is null or p_days < 1 or p_days > 30 or p_max < 1 then raise exception 'trial settings out of range'; end if;
  perform pg_advisory_xact_lock(hashtext('ziffr-trial-workspaces'));
  select * into place from trial_workspace_place(p_person, p_max);
  if place.answer <> 'ok' then return place.answer; end if;
  -- Null when the person owns nothing yet: the trigger then makes the Organisation.
  insert into workspaces (name, trial_ends_at, trial_group, organisation_id)
    values (p_name, coalesce(place.ends_at, now() + make_interval(days => p_days)), place.trial, organisation_to_join(p_person))
    returning id into ws;
  insert into memberships (workspace_id, user_id, role) values (ws, p_person, 'owner');
  return 'ok:' || ws::text;
end;
$$;
revoke execute on function create_trial_workspace(text, text, int, int) from public, anon, authenticated;
grant execute on function create_trial_workspace(text, text, int, int) to service_role;
