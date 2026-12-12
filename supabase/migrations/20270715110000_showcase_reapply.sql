-- Showcases from git, spec 0102 ticket 6 review: a rollback or an unhold stores the file it re-applies and queues the apply as ONE
-- database step. If the queue refuses (a job running, builds an hour, quotas, a stale expected Version), the store is undone with it, so a
-- file is never stored without its job, and no restore step exists that a starting worker could overtake.
create function showcase_reapply(p_showcase uuid, p_bytes bytea, p_type text, p_digest text, p_workspaces integer, p_by text,
  p_uploads_per_hour integer, p_max_workspaces integer, p_max_total integer, p_builds_per_hour integer,
  p_check_expect boolean default false, p_expect integer default null, p_source jsonb default null, p_provenance text default null)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform showcase_bundle_put(p_showcase, p_bytes, p_type, p_digest, p_workspaces, p_by, p_uploads_per_hour, p_max_workspaces, p_max_total);
  return showcase_job_queue(p_showcase, 'apply', p_by, p_builds_per_hour, p_max_workspaces, p_max_total, p_check_expect, p_expect, p_source, p_provenance);
end $$;
revoke all on function showcase_reapply(uuid, bytea, text, text, integer, text, integer, integer, integer, integer, boolean, integer, jsonb, text) from public, anon, authenticated;
grant execute on function showcase_reapply(uuid, bytea, text, text, integer, text, integer, integer, integer, integer, boolean, integer, jsonb, text) to service_role;
