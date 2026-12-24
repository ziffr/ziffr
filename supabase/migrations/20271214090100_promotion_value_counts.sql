-- Promotion (GLOSSARY: Promotion; spec 0136, ticket #3658): how many values and by-period targets or projections each of
-- the named Metrics of one Workspace has, in one call, for the preview's warnings. Counts only; for the core alone.
create function public.promotion_value_counts(p_workspace uuid, p_metrics bigint[])
returns table (metric_id bigint, observations bigint, series bigint)
language sql stable set search_path = public as $$
  select m.id,
    (select count(*) from observations o where o.workspace_id = p_workspace and o.metric_id = m.id),
    (select count(*) from series_values s where s.workspace_id = p_workspace and s.metric_id = m.id)
  from unnest(p_metrics) as m (id)
$$;
revoke execute on function public.promotion_value_counts(uuid, bigint[]) from public, anon, authenticated;
grant execute on function public.promotion_value_counts(uuid, bigint[]) to service_role;
