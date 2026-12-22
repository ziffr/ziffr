-- The demo's Cost per order (GLOSSARY: Demo Mode, Usual range, Pinned Metric): its latest month was the deliberate spike of the
-- seed (a 4,200 € invoice booked as 42,000 €), which put Cost per order (71.4 €) above Average order value (71.3 €), so the demo
-- shop looked loss-making. The spike stays, so the usual-range chart still marks an unusual value (the usual range is 45-52 €),
-- but is lowered to 56.5 € per order: Margin (Revenue minus Cost, Cost being what Cost per order divides) then sits at about
-- 20 %, and Gross margin (a Metric of its own, 38 %, before staff and marketing) stays above it, as it should.
-- The seed itself (`demo_reset`, an earlier migration) still books the 42,000 € spike, so the fix is part of
-- `prototype_seed_home_pins`, which the demo's reset, `supabase/seed.sql` and Docker's first start call after it; the same
-- function runs once here for a demo that exists. It changes nothing twice: only a latest Cost above 60 € per order is lowered.
-- Replaces the function of 20270830090000_demo_pins_usual_range.sql, with the pins unchanged. Demo rows only, `ziffr.demo_seed` on (rule 5).
create or replace function prototype_seed_home_pins() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
begin
  if not exists (select 1 from workspaces where id = demo) then
    return;
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);
  -- The spike of the latest month, lowered to 56.5 € per order of that month's Orders.
  update observations o set value = round(56.5 * ord.value)
  from metrics c, metrics n, observations ord
  where c.workspace_id = demo and c.slug = 'cost' and o.metric_id = c.id
    and n.workspace_id = demo and n.slug = 'orders' and ord.metric_id = n.id and ord.period_start = o.period_start
    and o.period_start = (select max(x.period_start) from observations x where x.metric_id = c.id)
    and ord.value > 0 and o.value > 60 * ord.value;
  if not exists (select 1 from profiles where id = 'sara')
     or exists (select 1 from pinned_metrics where workspace_id = demo and person_id = 'sara') then
    return;
  end if;
  insert into pinned_metrics (workspace_id, person_id, metric_id, position)
  select demo, 'sara', m.id, row_number() over (order by w.ord) - 1
  from (values (1, 'revenue'), (2, 'team-health-check'), (3, 'gross-margin'), (4, 'customer-satisfaction'),
               (5, 'average-order-value'), (6, 'cost-per-order')) as w(ord, slug)
  join metrics m on m.workspace_id = demo and m.slug = w.slug and m.archived_at is null;
end $$;
revoke execute on function prototype_seed_home_pins() from public, anon, authenticated;
grant execute on function prototype_seed_home_pins() to service_role;

do $$
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  perform prototype_seed_home_pins();
end $$;
