-- Spec 0148: a Workspace Webhook's Workflow and Metric filter is saved in the same statement as the Webhook, so it is never
-- there, even for a moment, hearing more than was asked for. Replaces create_webhook of
-- 20270107510000_workspace_webhooks_count_own.sql; the two new parameters default to "everything".
drop function create_webhook(uuid, uuid, text, text, text, text[], text, int);
create function create_webhook(p_id uuid, p_ws uuid, p_name text, p_url text, p_secret text, p_events text[], p_by text, p_max int, p_workflows bigint[] default '{}', p_metrics integer[] default '{}') returns text
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('webhooks:' || p_ws::text));
  if (select count(*) from webhooks where workspace_id = p_ws
        and (owner_id is null or exists (select 1 from workspaces where id = p_ws and trial_ends_at is not null))) >= p_max then return 'limit'; end if;
  insert into webhooks (id, workspace_id, name, url, secret, events, created_by, only_workflow_ids, only_metric_ids) values (p_id, p_ws, p_name, p_url, p_secret, p_events, p_by, p_workflows, p_metrics);
  return 'ok';
end $$;
revoke execute on function create_webhook(uuid, uuid, text, text, text, text[], text, int, bigint[], integer[]) from public, anon, authenticated;
grant execute on function create_webhook(uuid, uuid, text, text, text, text[], text, int, bigint[], integer[]) to service_role;
