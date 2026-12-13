-- Continuing a stopped Workspace import (spec 0111 ticket 7, #2889): the Installation's limit of imports that run is counted and the
-- stopped job claimed in one locked step, under the lock begin_workspace_import takes, so resumes and first starts made at once cannot
-- pass it. Answers 'ok', 'busy' (at the limit; the job stays stopped) or 'gone' (not a stopped job of this person). Sets the new run token.
-- For the server's own role only. Add-only. Down path (by hand): drop the function.
create or replace function resume_workspace_import(p_job uuid, p_person text, p_run uuid, p_max int, p_temp text) returns text language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('workspace_imports'));
  if (select count(*) from workspace_imports where status in ('checking', 'importing')) >= p_max then
    return 'busy';
  end if;
  update workspace_imports set status = 'importing', run_id = p_run, step = 'Checking the file', temp_path = p_temp, problem = null, finished_at = null, updated_at = now()
    where id = p_job and created_by = p_person and status = 'stopped';
  return case when found then 'ok' else 'gone' end;
end $$;
revoke all on function resume_workspace_import(uuid, text, uuid, int, text) from public, anon, authenticated;
grant execute on function resume_workspace_import(uuid, text, uuid, int, text) to service_role;
