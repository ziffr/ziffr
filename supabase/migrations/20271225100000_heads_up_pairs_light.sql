-- The Heads-ups' read of the pair table, without repeating every column's name on every row (GLOSSARY: Heads-up). A Workspace with a
-- hundred Metrics has thousands of pairs, and most of what `visible_heads_up_pairs` answered was those names, written as jsonb. This
-- answers the same rows in the same order from ONE statement (one snapshot, as before): whether the Workspace's scan was capped and,
-- only if it was not, the names once (`columns`) and each pair's values in that order (`rows`), as plain json.
-- Security: the same limits as `visible_heads_up_pairs`: only pairs whose two Metrics are both among `p_ids` (the Metrics the person may
-- see, decided by the core), and only the core's service key may call it. That function stays for the app's earlier version, which
-- still runs while an update is under way.
create or replace function visible_heads_up_pairs_light(p_ws uuid, p_ids int[])
returns json language sql stable security definer set search_path = public as $$
  with scan as (select coalesce((select capped from heads_up_scans where workspace_id = p_ws), false) as capped)
  select json_build_object(
    'capped', scan.capped,
    'columns', json_build_array('metric_a', 'metric_b', 'span', 'through',
      'lag', 'r', 'n', 'n_eff', 'p_delays', 'p', 'tries', 'meets', 'r_first', 'n_first', 'r_second', 'n_second',
      'before_lag', 'before_r', 'before_n', 'before_n_eff', 'before_p_delays', 'before_p', 'before_tries', 'before_meets',
      'before_r_first', 'before_n_first', 'before_r_second', 'before_n_second', 'recent_r', 'recent_n', 'recent_low', 'recent_drop_p'),
    'rows', case when scan.capped then '[]'::json else coalesce((
      select json_agg(json_build_array(metric_a, metric_b, span, through,
        lag, r, n, n_eff, p_delays, p, tries, meets, r_first, n_first, r_second, n_second,
        before_lag, before_r, before_n, before_n_eff, before_p_delays, before_p, before_tries, before_meets,
        before_r_first, before_n_first, before_r_second, before_n_second, recent_r, recent_n, recent_low, recent_drop_p) order by metric_a, metric_b)
      from heads_up_pairs
      where workspace_id = p_ws and metric_a = any (p_ids) and metric_b = any (p_ids)), '[]'::json) end)
  from scan;
$$;
revoke execute on function visible_heads_up_pairs_light(uuid, int[]) from public, anon, authenticated;
grant execute on function visible_heads_up_pairs_light(uuid, int[]) to service_role;
