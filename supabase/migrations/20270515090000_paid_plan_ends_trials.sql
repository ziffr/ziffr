-- A paid plan ends the Workspace trials of its Organisation (#2133; GLOSSARY: Organisation, Trial Workspace, Size).
-- Ziffr Cloud says on the Organisation that it has a paid plan. From then on none of its Workspaces is a trial: a trial that
-- is still running, or one that ended and waits for deletion, becomes an ordinary Workspace. Buying never costs data, so
-- they are all kept even above the Workspace Allowance; a new Workspace over it is still refused.
alter table organisations add column paid_plan boolean not null default false;

-- As before (20270430110000), except that the conversions below are let through, in their own transaction only.
create or replace function workspaces_within_allowance() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_allowance int;
begin
  if tg_op = 'UPDATE' and current_setting('ziffr.paid_conversion', true) = 'on' then return null; end if;
  if new.id = 'd3e00000-0000-4000-8000-000000000001' or new.trial_ends_at is not null or new.practice_for is not null
     or new.closed_because is not null then
    return null;
  end if;
  if tg_op = 'UPDATE' and ((old.trial_ends_at is null and old.practice_for is null) or old.closed_because is not null) then return null; end if;
  select workspace_allowance into v_allowance from organisations where id = new.organisation_id;
  if v_allowance is null then return null; end if;
  perform 1 from organisations where id = new.organisation_id for no key update;
  if organisation_workspace_count(new.organisation_id) > v_allowance then
    raise exception 'workspace_allowance' using errcode = 'ZF449';
  end if;
  return null;
end $$;

-- The one place trials end for a paid plan. p_paid null keeps what is stored. While the plan is paid, every trial of the
-- Organisation that nobody is deleting becomes ordinary; calling it again changes nothing more. Left alone: a Workspace
-- Ziffr Cloud cancelled, one a person asked to delete, one being deleted. What closing a trial revoked stays revoked.
-- Returns the Workspaces it converted.
create function organisation_paid_plan_set(p_organisation uuid, p_paid boolean) returns setof uuid
language plpgsql security definer set search_path = public as $$
declare v_paid boolean; v_id uuid;
begin
  -- Workspaces, then the Organisation (as organisation_pool_set). FOR UPDATE waits for a Workspace being made in it, so
  -- the loop below sees it.
  perform 1 from workspaces where organisation_id = p_organisation order by id for update;
  perform 1 from organisations where id = p_organisation for update;
  update organisations set paid_plan = coalesce(p_paid, paid_plan) where id = p_organisation and not implicit
    returning paid_plan into v_paid;
  if v_paid is not true then return; end if;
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
    return next v_id;
  end loop;
  perform set_config('ziffr.paid_conversion', '', true);
end $$;
revoke execute on function organisation_paid_plan_set(uuid, boolean) from public, anon, authenticated;
grant execute on function organisation_paid_plan_set(uuid, boolean) to service_role;
