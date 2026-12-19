-- Which of some Metrics have a Breakdown at all (GLOSSARY: Breakdown): one distinct list, so a widget chooser can offer only
-- Metrics a "breakdown" widget can draw, without reading any rows. Same test as latest_breakdowns: a value with breakdown rows.
create or replace function metrics_with_breakdown(p_workspace uuid, p_metric_ids integer[])
returns integer[] language sql stable set search_path = public as $$
  select coalesce(array_agg(distinct o.metric_id), '{}'::integer[])
  from observations o
  where o.workspace_id = p_workspace and o.metric_id = any (p_metric_ids)
    and exists (select 1 from breakdown_rows b where b.observation_id = o.id and b.workspace_id = p_workspace)
$$;

-- Only the core calls it, with the service role, after deciding what the person may see.
revoke execute on function metrics_with_breakdown(uuid, integer[]) from public, anon, authenticated;
grant execute on function metrics_with_breakdown(uuid, integer[]) to service_role;
