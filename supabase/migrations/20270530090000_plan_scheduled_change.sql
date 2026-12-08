-- A coming change of an Organisation's plan (GLOSSARY: plan, Organisation, Workspace Deletion Request): Ziffr Cloud may say
-- that on a day the plan changes to another, or ends. A plan that is ending no longer keeps the last Workspace. Also, two
-- database steps now say what they did, so the Owners are told exactly when their request to delete ended. Service role only.

alter table organisations
  add column plan_scheduled_on timestamptz,
  add column plan_scheduled_size text check (plan_scheduled_size is null or char_length(plan_scheduled_size) between 1 and 60),
  -- A name without a day means nothing; a day without a name says the plan ends.
  add constraint organisations_plan_scheduled_day check (plan_scheduled_size is null or plan_scheduled_on is not null);

-- Whether this is the last Workspace of a paying Organisation, ending or not: the body workspace_holds_paid_plan had
-- (20270529090000), with the same lock on the Organisation's row.
create function workspace_last_of_plan(p_workspace uuid, p_waiting_leaves boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  select organisation_id into v_org from workspaces where id = p_workspace;
  if v_org is null or not organisation_is_paying(v_org) then return false; end if;
  perform 1 from organisations where id = v_org for no key update;
  return not exists (
    select 1 from workspaces w
     where w.organisation_id = v_org and w.id <> p_workspace and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
       and w.practice_for is null and w.trial_ends_at is null and w.closed_because is null and w.deleting_at is null
       and w.closed_by_admin_at is null
       and not (p_waiting_leaves and exists (select 1 from workspace_deletions d where d.workspace_id = w.id and not d.by_installation_admin)));
end $$;
revoke execute on function workspace_last_of_plan(uuid, boolean) from public, anon, authenticated;
grant execute on function workspace_last_of_plan(uuid, boolean) to service_role;

-- The last Workspace stays only while the plan is not ending.
create or replace function workspace_holds_paid_plan(p_workspace uuid, p_waiting_leaves boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not workspace_last_of_plan(p_workspace, p_waiting_leaves) then return false; end if;
  return not exists (select 1 from workspaces w join organisations o on o.id = w.organisation_id
                      where w.id = p_workspace and o.plan_scheduled_on is not null and o.plan_scheduled_size is null);
end $$;

-- organisation_paid_plan_set as it was (20270529090000), except that a plan that is ending ends no request, and that it
-- answers both what it converted and which requests it ended: {"converted": [ids], "ended": [ids]}.
create function organisation_plan_settle(p_organisation uuid, p_paid boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_was boolean; v_paid boolean; v_ending boolean; v_id uuid; v_ended uuid[] := '{}'; v_converted uuid[] := '{}';
begin
  -- Workspaces, then the Organisation (as organisation_pool_set). FOR UPDATE waits for a Workspace being made in it, so
  -- the loop below sees it.
  perform 1 from workspaces where organisation_id = p_organisation order by id for update;
  select paid_plan, plan_scheduled_on is not null and plan_scheduled_size is null into v_was, v_ending
    from organisations where id = p_organisation for update;
  update organisations set paid_plan = coalesce(p_paid, paid_plan) where id = p_organisation and not implicit
    returning paid_plan into v_paid;
  if v_paid is true and v_ending is not true and not exists (
      select 1 from workspaces w
       where w.organisation_id = p_organisation and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and w.practice_for is null
         and w.closed_because is null and w.deleting_at is null and w.closed_by_admin_at is null
         and not exists (select 1 from workspace_deletions d where d.workspace_id = w.id and not d.by_installation_admin)) then
    with gone as (
      delete from workspace_deletions d using workspaces w
        where w.id = d.workspace_id and w.organisation_id = p_organisation and not d.by_installation_admin
        returning d.workspace_id)
    select coalesce(array_agg(workspace_id), '{}') into v_ended from gone;
  end if;
  -- The default limit comes and goes with the plan, so every Workspace settles when the flag changes.
  if v_paid is distinct from v_was then
    perform workspace_limit_settle(w.id) from workspaces w where w.organisation_id = p_organisation;
  end if;
  if v_paid is true then
    perform set_config('ziffr.paid_conversion', 'on', true);
    for v_id in
      update workspaces w set trial_ended_at = least(w.trial_ends_at, now()), trial_ends_at = null, trial_closed_at = null,
          trial_grace_days = null, trial_kept_at = now()
        where w.organisation_id = p_organisation and w.id <> 'd3e00000-0000-4000-8000-000000000001' and w.practice_for is null
          and w.trial_ends_at is not null and w.closed_because is null and w.deleting_at is null
          and not exists (select 1 from workspace_deletions d where d.workspace_id = w.id)
        returning w.id
    loop
      -- As keep_trial: keys and View Links get back the end dates they were made with.
      update access_keys set expires_on = requested_expires_on
        where workspace_id = v_id and revoked_at is null and requested_expires_on is not null and requested_expires_on > expires_on;
      update view_links set expires_at = requested_expires_at
        where workspace_id = v_id and revoked_at is null and requested_expires_at is not null and requested_expires_at > expires_at;
      perform workspace_limit_settle(v_id);
      v_converted := v_converted || v_id;
    end loop;
    perform set_config('ziffr.paid_conversion', '', true);
  end if;
  return jsonb_build_object('converted', to_jsonb(v_converted), 'ended', to_jsonb(v_ended));
end $$;
revoke execute on function organisation_plan_settle(uuid, boolean) from public, anon, authenticated;
grant execute on function organisation_plan_settle(uuid, boolean) to service_role;

-- Kept for a server of the version before, which runs during an upgrade.
create or replace function organisation_paid_plan_set(p_organisation uuid, p_paid boolean) returns setof uuid
language plpgsql security definer set search_path = public as $$
begin
  return query select jsonb_array_elements_text(organisation_plan_settle(p_organisation, p_paid) -> 'converted')::uuid;
end $$;

-- delete_requested_workspace, and why it did not delete: 'deleted', 'kept_for_plan' or 'refused'. The same locks, taken in
-- the same order, so what it answers is what that step decided.
create function delete_requested_workspace_outcome(p_workspace uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_by_admin boolean; v_plan boolean := false;
begin
  perform 1 from workspaces where id = p_workspace for update;
  select by_installation_admin into v_by_admin from workspace_deletions where workspace_id = p_workspace and run_at <= now() for update;
  if found and not v_by_admin and not exists (select 1 from workspace_limits where workspace_id = p_workspace and set_by = 'cloud') then
    v_plan := workspace_holds_paid_plan(p_workspace);
  end if;
  if delete_requested_workspace(p_workspace) then return 'deleted'; end if;
  return case when v_plan then 'kept_for_plan' else 'refused' end;
end $$;
revoke execute on function delete_requested_workspace_outcome(uuid) from public, anon, authenticated;
grant execute on function delete_requested_workspace_outcome(uuid) to service_role;
