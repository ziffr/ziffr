-- A Workspace with a running plan stays until the plan has ended (GLOSSARY: Workspace Deletion Request, Organisation). The
-- Organisation goes with its last Workspace, and with it the way to Plan and billing, so that Workspace is not deleted by
-- a person's request, by Delete now or at the end of a trial. An Installation Admin's request is unchanged. A self-hosted
-- Installation has no paying Organisation (the implicit one never is), so nothing changes there. Service role only.

-- Whether deleting this Workspace would leave a paying Organisation without one it can be paid from. With p_waiting_leaves,
-- a Workspace already waiting at a person's request counts as gone (asking for a second one is asking for both). The
-- Organisation's row is locked, so two deletions of two Workspaces cannot each count on the other; callers that lock the
-- Workspace do so first, the order of organisation_paid_plan_set.
create function workspace_holds_paid_plan(p_workspace uuid, p_waiting_leaves boolean default false) returns boolean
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
revoke execute on function workspace_holds_paid_plan(uuid, boolean) from public, anon, authenticated;
grant execute on function workspace_holds_paid_plan(uuid, boolean) to service_role;

-- As before (20270524100000), and refused for the last Workspace of a paying Organisation.
create or replace function delete_workspace_now(p_workspace uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where id = p_workspace and id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and practice_for is null and closed_by_admin_at is null for update;
  if not found then return false; end if;
  perform 1 from memberships where workspace_id = p_workspace and user_id = p_person and role = 'owner' for update;
  if not found then return false; end if;
  if exists (select 1 from workspace_limits where workspace_id = p_workspace and set_by = 'cloud') then return false; end if;
  if workspace_holds_paid_plan(p_workspace) then return false; end if;
  update workspaces set keyed_at = coalesce(keyed_at, now()) where id = p_workspace;
  delete from workspace_keys where workspace_id = p_workspace;
  if not exists (select 1 from installation_audit_events where kind = 'workspace.key_destroyed' and subject = p_workspace::text) then
    insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.key_destroyed', p_workspace::text);
  end if;
  delete from workspaces where id = p_workspace;
  insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.deleted_now', p_workspace::text);
  return true;
end $$;

-- As before (20270414100000), and a person's request for the last Workspace of a paying Organisation ends here too.
create or replace function delete_requested_workspace(p_workspace uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_by_admin boolean;
begin
  perform 1 from workspaces where id = p_workspace and id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and practice_for is null for update;
  if not found then return false; end if;
  select by_installation_admin into v_by_admin from workspace_deletions where workspace_id = p_workspace and run_at <= now() for update;
  if not found then return false; end if;
  if exists (select 1 from workspace_limits where workspace_id = p_workspace and set_by = 'cloud')
     or (not v_by_admin and workspace_holds_paid_plan(p_workspace)) then
    delete from workspace_deletions where workspace_id = p_workspace;
    return false;
  end if;
  update workspaces set keyed_at = coalesce(keyed_at, now()) where id = p_workspace;
  delete from workspace_keys where workspace_id = p_workspace;
  if not exists (select 1 from installation_audit_events where kind = 'workspace.key_destroyed' and subject = p_workspace::text) then
    insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.key_destroyed', p_workspace::text);
  end if;
  delete from workspaces where id = p_workspace;
  insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.deleted_requested', p_workspace::text);
  return true;
end $$;

-- As before (20270120700000), and a trial that is the last Workspace of a paying Organisation is not claimed. One closed
-- because Ziffr Cloud cancelled its plan is, and so is one a deletion already claimed and stopped half-way.
create or replace function claim_trial_for_deletion(p_workspace uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare v workspaces%rowtype;
begin
  select * into v from workspaces where id = p_workspace and trial_ends_at is not null and trial_kept_at is null for update;
  if not found then return false; end if;
  if v.closed_because is null and v.deleting_at is null and workspace_holds_paid_plan(p_workspace) then return false; end if;
  update workspaces set deleting_at = now() where id = p_workspace;
  return true;
end $$;

-- As before (20270516090000), and first: when every Workspace of the Organisation waits at a person's request, those
-- requests end with the plan, so a request made before the purchase deletes nothing after it and the trial is converted.
create or replace function organisation_paid_plan_set(p_organisation uuid, p_paid boolean) returns setof uuid
language plpgsql security definer set search_path = public as $$
declare v_was boolean; v_paid boolean; v_id uuid;
begin
  -- Workspaces, then the Organisation (as organisation_pool_set). FOR UPDATE waits for a Workspace being made in it, so
  -- the loop below sees it.
  perform 1 from workspaces where organisation_id = p_organisation order by id for update;
  select paid_plan into v_was from organisations where id = p_organisation for update;
  update organisations set paid_plan = coalesce(p_paid, paid_plan) where id = p_organisation and not implicit
    returning paid_plan into v_paid;
  if v_paid is true and not exists (
      select 1 from workspaces w
       where w.organisation_id = p_organisation and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and w.practice_for is null
         and w.closed_because is null and w.deleting_at is null and w.closed_by_admin_at is null
         and not exists (select 1 from workspace_deletions d where d.workspace_id = w.id and not d.by_installation_admin)) then
    delete from workspace_deletions d using workspaces w
      where w.id = d.workspace_id and w.organisation_id = p_organisation and not d.by_installation_admin;
  end if;
  -- The default limit comes and goes with the plan, so every Workspace settles when the flag changes.
  if v_paid is distinct from v_was then
    perform workspace_limit_settle(w.id) from workspaces w where w.organisation_id = p_organisation;
  end if;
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
