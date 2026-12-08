-- An Owner deletes their Workspace at once (spec 0084 decision 6, amended 8 December 2026; GLOSSARY: Workspace Deletion
-- Request). A step of its own, so the seven days of a request stay as they were: the table's check and
-- delete_requested_workspace are unchanged, and an Installation Admin has no way here. Service role only.

-- Deletes a Workspace for one of its Owners, in one step under its row lock, only while it may be: the demo, a Practice
-- Workspace, a Workspace with a paid plan and a person who is not (or no longer) an Owner leave it as it is. First the key
-- (spec 0028), with the audit line by id, then the Workspace, whose rows (a waiting request too) go with it, and one line
-- that its Owner deleted it. The audit keeps the Workspace's id, never its name.
create function delete_workspace_now(p_workspace uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where id = p_workspace and id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and practice_for is null and closed_by_admin_at is null for update;
  if not found then return false; end if;
  perform 1 from memberships where workspace_id = p_workspace and user_id = p_person and role = 'owner' for update;
  if not found then return false; end if;
  if exists (select 1 from workspace_limits where workspace_id = p_workspace and set_by = 'cloud') then return false; end if;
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
revoke execute on function delete_workspace_now(uuid, text) from public, anon, authenticated;
grant execute on function delete_workspace_now(uuid, text) to service_role;
