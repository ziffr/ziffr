-- The demo's Churn rate follows the support tickets of two months before over its whole history (issue 2493; GLOSSARY: Demo Mode,
-- Method). The three years of history (20270125130000) plant that delay, but the last thirteen months are the older seed's
-- made-up values with no such relation, so the lagged correlation found a delay of the trend instead. Those months are set by the
-- history's own formula from the tickets that are there. March 2026 stays as it is: it is the landing page's example
-- (3.4 % corrected to 3.1 %). Only a value that still holds what the seed put there is changed, so what a person changed, and any
-- copy of the demo in another Workspace, stays as it is. Only the demo Workspace, with `ziffr.demo_seed` on.
create or replace function prototype_seed_churn_delay() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  churn int; tix int;
begin
  select id into churn from metrics where workspace_id = demo and slug = 'churn-rate' and archived_at is null;
  select id into tix from metrics where workspace_id = demo and slug = 'support-tickets';
  if churn is null or tix is null then return; end if;
  perform set_config('ziffr.demo_seed', 'on', true);
  update observations o set value = round((3.0 + 0.012 * (t.value - 330) + prototype_wobble('churn' || s.month) * 0.15)::numeric, 1)
    from (values
      (date '2025-10-01', 2.9), (date '2025-11-01', 3.0), (date '2025-12-01', 3.3), (date '2026-01-01', 3.2), (date '2026-02-01', 2.8),
      (date '2026-04-01', 2.9), (date '2026-05-01', 2.7), (date '2026-06-01', 2.8), (date '2026-07-01', 3.0), (date '2026-08-01', 2.6),
      (date '2026-09-01', 2.8), (date '2026-10-01', 2.7)
    ) as s(month, old)
    cross join lateral (select value::numeric as value from observations where metric_id = tix and period_start = (s.month - interval '2 months')::date
      order by created_at desc, id desc limit 1) t
    where o.workspace_id = demo and o.metric_id = churn and o.period_start = s.month and o.value::numeric = s.old
      and o.original_value is null and o.submitter_id = 'lena' and o.source = 'mail';
  perform set_config('ziffr.demo_seed', 'off', true);
end $$;
revoke execute on function prototype_seed_churn_delay() from public, anon, authenticated;
grant execute on function prototype_seed_churn_delay() to service_role;

-- Every caller of the history (the demo's reset, supabase/seed.sql, Docker's first start) gets the delay too: the history keeps its
-- body under a new name, and its old name runs both.
alter function prototype_seed_history() rename to prototype_seed_history_months;
create function prototype_seed_history() returns void language plpgsql security definer set search_path = public as $$
begin
  perform prototype_seed_history_months();
  perform prototype_seed_churn_delay();
end $$;
revoke execute on function prototype_seed_history() from public, anon, authenticated;
grant execute on function prototype_seed_history() to service_role;

select prototype_seed_churn_delay();
