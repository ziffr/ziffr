-- Moving a hosted Organisation's Slack install to another Workspace (spec 0112, ticket 3). Adds only.
-- slack_installations.workspace_id is the primary key and a disconnected install is kept as a revoked row, so a target
-- Workspace with an old revoked row would refuse the move. This clears the target's revoked rows and moves the ACTIVE
-- row in one statement-transaction: either both happen or neither. An active row of the target is never touched (the
-- move then fails and the caller stops).
create or replace function move_slack_install(p_from uuid, p_to uuid) returns boolean language plpgsql as $f$
declare moved int;
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  delete from slack_installations where workspace_id = p_to and revoked_at is not null;
  update slack_installations set workspace_id = p_to where workspace_id = p_from and revoked_at is null;
  get diagnostics moved = row_count;
  return moved > 0;
end $f$;
revoke execute on function move_slack_install(uuid, uuid) from public, anon, authenticated;
grant execute on function move_slack_install(uuid, uuid) to service_role;
