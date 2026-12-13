-- Delete account and its Workspaces (issue 2946 part 2; spec 0071; GLOSSARY: Deleted person, Installation Admin). The
-- Installation Admin's request to delete a person's account (account_deletions, seven days, Keep my account) gets a second
-- mode: 'account_and_workspaces' also deletes the Workspaces the person is the ONLY Owner of, when the day comes. The plan
-- (which Workspaces) is stored with the request and decided again by the job; the admin's reason is stored for the audit
-- and never shown to the people. While such a request stands, the Workspaces in its plan take no new Metrics, values,
-- dashboards or decks ("closing"): the rule is read from the request itself, so keeping or cancelling it ends the closing
-- with nothing else to undo. Nothing here has a workspace_id column on account_deletions, so the demo guard does not apply.
alter table account_deletions
  add column mode text not null default 'account_only' check (mode in ('account_only', 'account_and_workspaces')),
  add column plan_workspace_ids uuid[] not null default '{}',
  add column reason text check (reason is null or char_length(reason) <= 300);

-- Whether a Workspace is in the plan of a waiting request to delete an account with its Workspaces.
create function workspace_closing_for_deletion(p_workspace uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from account_deletions d
    where d.confirmed_at is not null and d.mode = 'account_and_workspaces' and p_workspace = any (d.plan_workspace_ids));
$$;
revoke all on function workspace_closing_for_deletion(uuid) from public, anon, authenticated;

create function refuse_new_content_while_closing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if workspace_closing_for_deletion(new.workspace_id) then
    raise exception 'This Workspace is closing: its Owner''s account is being deleted, so it takes no new content.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function refuse_new_content_while_closing() from public, anon, authenticated;

create trigger metrics_closing before insert on metrics for each row execute function refuse_new_content_while_closing();
create trigger observations_closing before insert on observations for each row execute function refuse_new_content_while_closing();
create trigger dashboards_closing before insert on dashboards for each row execute function refuse_new_content_while_closing();
create trigger decks_closing before insert on decks for each row execute function refuse_new_content_while_closing();

-- delete_workspace_now as in 20270529090100, for the run of "Delete account and its Workspaces": it also refuses, under the
-- Workspace's row lock, when another Owner has joined since the plan was made (the Workspace is then only left, not deleted).
create function delete_workspace_now_if_sole(p_workspace uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where id = p_workspace and id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and practice_for is null and closed_by_admin_at is null for update;
  if not found then return false; end if;
  -- Every membership of the Workspace is locked first, so a promotion to Owner cannot slip in between the check and the delete.
  perform 1 from memberships where workspace_id = p_workspace for update;
  perform 1 from memberships where workspace_id = p_workspace and user_id = p_person and role = 'owner';
  if not found then return false; end if;
  if exists (select 1 from memberships where workspace_id = p_workspace and role = 'owner' and user_id <> p_person and not person_blocked_in(user_id, p_workspace)) then return false; end if;
  if exists (select 1 from workspace_limits where workspace_id = p_workspace and set_by = 'cloud') then return false; end if;
  if workspace_holds_paid_plan(p_workspace) then return false; end if;
  update workspaces set keyed_at = coalesce(keyed_at, now()) where id = p_workspace;
  delete from workspace_keys where workspace_id = p_workspace;
  if not exists (select 1 from installation_audit_events where kind = 'workspace.key_destroyed' and subject = p_workspace::text) then
    insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.key_destroyed', p_workspace::text);
  end if;
  delete from workspaces where id = p_workspace;
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    values (left(p_person, 64), coalesce((select left(nullif(btrim(name), ''), 120) from profiles where id = p_person), 'Someone'), 'workspace.deleted_now', p_workspace::text);
  return true;
end $$;
revoke execute on function delete_workspace_now_if_sole(uuid, text) from public, anon, authenticated;
grant execute on function delete_workspace_now_if_sole(uuid, text) to service_role;

-- The Workspaces among `p_workspaces` that would take the last Workspace of a running paid plan with them: every other
-- Workspace of that Organisation that counts (the same rule as workspace_last_of_plan) is outside the set, none is left. The
-- person's Workspaces are looked at as ONE set, so deleting them one after the other cannot end with the last one refused.
-- Locks the Organisation rows (in id order). A plan that is going to end does not keep a Workspace.
create function workspaces_hold_paid_plan(p_workspaces uuid[]) returns uuid[]
language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_held uuid[] := '{}';
begin
  for v_org in select distinct organisation_id from workspaces where id = any(p_workspaces) and organisation_id is not null order by 1 loop
    if not organisation_is_paying(v_org) then continue; end if;
    perform 1 from organisations where id = v_org for no key update;
    if exists (select 1 from organisations o where o.id = v_org and o.plan_scheduled_on is not null and o.plan_scheduled_size is null) then continue; end if;
    if not exists (
      select 1 from workspaces w
       where w.organisation_id = v_org and not (w.id = any(p_workspaces)) and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
         and w.practice_for is null and w.trial_ends_at is null and w.closed_because is null and w.deleting_at is null
         and w.closed_by_admin_at is null) then
      v_held := v_held || array(select id from workspaces where organisation_id = v_org and id = any(p_workspaces));
    end if;
  end loop;
  return v_held;
end $$;
revoke execute on function workspaces_hold_paid_plan(uuid[]) from public, anon, authenticated;
grant execute on function workspaces_hold_paid_plan(uuid[]) to service_role;
