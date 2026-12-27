-- The values a page draws (GLOSSARY: Observation), in less time. latest_observations and recent_observations name every
-- column on every value and build a jsonb document first; a page of a hundred Metrics spent most of its time there. These two
-- answer the same values in the same order, each as a list in a fixed order of columns:
--   id, metric_id, period_start, value, value_sealed, submitter_id, source, original_value, original_value_sealed,
--   access_key_id, created_at
-- (OBSERVATION_COLUMNS in packages/core/src/workspace-data.ts). The older two stay for an app of the release before.
-- SECURITY (AGENTS.md rule 3, spec 0107): as before, a period waiting for approval, or rejected, is left out unless p_with_held.

create function public.latest_observation_rows(p_workspace uuid, p_metric_ids integer[] default null, p_from date default null, p_to date default null, p_with_held boolean default false)
returns json language sql stable set search_path = public as $$
  select coalesce(json_agg(json_build_array(o.id, o.metric_id, o.period_start, o.value, o.value_sealed, o.submitter_id, o.source, o.original_value, o.original_value_sealed, o.access_key_id, o.created_at) order by o.metric_id, o.period_start), '[]'::json)
  from (
    select distinct on (metric_id, period_start) id, metric_id, period_start, value, value_sealed, submitter_id, source, original_value, original_value_sealed, access_key_id, created_at
    from observations ob
    where workspace_id = p_workspace
      and metric_id = any (coalesce(p_metric_ids, (select array_agg(m.id) from metrics m where m.workspace_id = p_workspace)))
      and (p_from is null or period_start >= p_from)
      and (p_to is null or period_start <= p_to)
      and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
    order by metric_id, period_start, created_at desc, id desc
  ) o
$$;

-- Metric by Metric, so the read stops at the last p_points periods instead of passing over every value.
create function public.recent_observation_rows(p_workspace uuid, p_points integer, p_metric_ids integer[] default null, p_with_held boolean default false)
returns json language sql stable set search_path = public as $$
  select coalesce(json_agg(json_build_array(r.id, r.metric_id, r.period_start, r.value, r.value_sealed, r.submitter_id, r.source, r.original_value, r.original_value_sealed, r.access_key_id, r.created_at) order by r.metric_id, r.period_start), '[]'::json)
  from metrics m
  cross join lateral (
    select distinct on (ob.period_start) ob.*
    from observations ob
    where ob.workspace_id = p_workspace and ob.metric_id = m.id
      and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
    order by ob.period_start desc, ob.created_at desc, ob.id desc
    limit greatest(p_points, 0)
  ) r
  where m.workspace_id = p_workspace and (p_metric_ids is null or m.id = any (p_metric_ids))
$$;

revoke all on function public.latest_observation_rows(uuid, integer[], date, date, boolean), public.recent_observation_rows(uuid, integer, integer[], boolean) from public, anon, authenticated;
grant execute on function public.latest_observation_rows(uuid, integer[], date, date, boolean), public.recent_observation_rows(uuid, integer, integer[], boolean) to service_role;
