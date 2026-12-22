-- Deleting a large Workspace (issue #3551). With thousands of Metrics the cascade through every value takes longer than
-- the 8 seconds an API call is given, so no product path could delete such a Workspace. The deletion stays ONE
-- transaction, keys and rows together, and the functions that do it get a time limit of their own: PostgREST applies a
-- function's statement_timeout to the call that runs it. A migration that replaces one of these functions must set it
-- again (checked by packages/core/src/deletion-time-limit.test.ts).

-- Deletes a trial (or cancelled Workspace) that was claimed for deletion, its Workspace Key destroyed in the same
-- transaction (spec 0028): a failure leaves both, and the next run takes it again. False when it is not one to delete.
create function delete_trial_workspace(p_workspace uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where id = p_workspace and trial_ends_at is not null and trial_kept_at is null and deleting_at is not null for update;
  if not found then return false; end if;
  update workspaces set keyed_at = coalesce(keyed_at, now()) where id = p_workspace;
  delete from workspace_keys where workspace_id = p_workspace;
  if not exists (select 1 from installation_audit_events where kind = 'workspace.key_destroyed' and subject = p_workspace::text) then
    insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.key_destroyed', p_workspace::text);
  end if;
  delete from workspaces where id = p_workspace;
  return true;
end $$;
revoke all on function delete_trial_workspace(uuid) from public, anon, authenticated;
grant execute on function delete_trial_workspace(uuid) to service_role;

alter function delete_trial_workspace(uuid) set statement_timeout = '5min';
alter function delete_workspace_now(uuid, text) set statement_timeout = '5min';
alter function delete_workspace_now_if_sole(uuid, text) set statement_timeout = '5min';
alter function delete_requested_workspace(uuid) set statement_timeout = '5min';
alter function delete_requested_workspace_outcome(uuid) set statement_timeout = '5min';
alter function delete_unused_workspace(uuid, integer) set statement_timeout = '5min';
alter function delete_practice_workspace(uuid, text) set statement_timeout = '5min';
alter function delete_showcase_workspace(uuid, text) set statement_timeout = '5min';
alter function delete_showcase_organisation(uuid, text) set statement_timeout = '5min';
alter function undo_import_workspace(uuid) set statement_timeout = '5min';
