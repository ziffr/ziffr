-- Delete account and its Workspaces, follow-ups (issue 2986; spec 0071). (1) delete_workspace_now_if_sole locks the membership
-- rows before the Workspace row, the order the demotion trigger uses, so a demotion at the same moment cannot deadlock it.
-- (2) run_done: what a run has already done to the person (signed out, removed from n Workspaces, n Workspaces deleted), kept
-- on the request so that a retry after a partial run tells the truth in its mails. Counts only, never a name; no
-- workspace_id column, so the demo guard does not apply.
alter table account_deletions add column run_done jsonb not null default '{}'::jsonb;

create or replace function delete_workspace_now_if_sole(p_workspace uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  -- Every membership of the Workspace is locked FIRST, then the Workspace row: the order the demotion trigger takes them in,
  -- so the two cannot deadlock. A promotion to Owner cannot slip in between the check and the delete either.
  perform 1 from memberships where workspace_id = p_workspace order by user_id for update;
  perform 1 from workspaces where id = p_workspace and id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and practice_for is null and closed_by_admin_at is null for update;
  if not found then return false; end if;
  perform 1 from memberships where workspace_id = p_workspace and user_id = p_person and role = 'owner';
  if not found then return false; end if;
  if exists (select 1 from memberships where workspace_id = p_workspace and role = 'owner' and user_id <> p_person) then return false; end if;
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
