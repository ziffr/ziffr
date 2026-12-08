-- A payment that did not go through (GLOSSARY: plan, Organisation): Ziffr Cloud may name the last day to update the card.
-- And a day named for a plan lasts through the end of that day in UTC: a plan ending today still counts as ending, so its
-- last Workspace may be deleted; an end before today does not. Both functions are otherwise as they were (20270530090100).

alter table organisations add column plan_payment_ends_on date;

create or replace function workspace_holds_paid_plan(p_workspace uuid, p_waiting_leaves boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not workspace_last_of_plan(p_workspace, p_waiting_leaves) then return false; end if;
  return not exists (select 1 from workspaces w join organisations o on o.id = w.organisation_id
                      where w.id = p_workspace and (o.plan_scheduled_on at time zone 'UTC')::date >= (now() at time zone 'UTC')::date and o.plan_scheduled_size is null);
end $$;

create or replace function organisation_plan_settle(p_organisation uuid, p_paid boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_was boolean; v_paid boolean; v_ending boolean; v_id uuid; v_ended uuid[] := '{}'; v_converted uuid[] := '{}';
begin
  -- Workspaces, then the Organisation (as organisation_pool_set). FOR UPDATE waits for a Workspace being made in it, so
  -- the loop below sees it.
  perform 1 from workspaces where organisation_id = p_organisation order by id for update;
  select paid_plan, (plan_scheduled_on at time zone 'UTC')::date >= (now() at time zone 'UTC')::date and plan_scheduled_size is null into v_was, v_ending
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
