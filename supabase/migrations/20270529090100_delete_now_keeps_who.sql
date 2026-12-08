-- delete_workspace_now as in 20270524100000, with the refusal of 20270529090000 for the last Workspace of a paying
-- Organisation: the audit line names the Owner who deleted, which the version of 20270529090000 left out.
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
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    values (left(p_person, 64), coalesce((select left(nullif(btrim(name), ''), 120) from profiles where id = p_person), 'Someone'), 'workspace.deleted_now', p_workspace::text);
  return true;
end $$;
