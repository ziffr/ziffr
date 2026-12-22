-- With Hierarchy cells (spec 0131) a Workspace holds far more values than a page reads. "p_metric_ids is null or ..." kept
-- these two reads from using the index by Metric, so each call passed over every value of the Workspace. The ids are now
-- always a list (the given one, or every Metric of the Workspace), which the index takes. Same answers as before.

create or replace function public.latest_observations(p_workspace uuid, p_metric_ids integer[] default null, p_from date default null, p_to date default null, p_with_held boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(o) order by o.metric_id, o.period_start), '[]'::jsonb)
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

create or replace function public.recent_observations(p_workspace uuid, p_points integer, p_metric_ids integer[] default null, p_with_held boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(r) - 'n' order by r.metric_id, r.period_start), '[]'::jsonb)
  from (
    select l.*, row_number() over (partition by l.metric_id order by l.period_start desc) as n
    from (
      select distinct on (metric_id, period_start) id, metric_id, period_start, value, value_sealed, submitter_id, source, original_value, original_value_sealed, access_key_id, created_at
      from observations ob
      where workspace_id = p_workspace and metric_id = any (coalesce(p_metric_ids, (select array_agg(m.id) from metrics m where m.workspace_id = p_workspace)))
        and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
      order by metric_id, period_start, created_at desc, id desc
    ) l
  ) r
  where r.n <= greatest(p_points, 0)
$$;
