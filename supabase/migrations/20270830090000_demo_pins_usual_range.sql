-- The demo's Pinned Metrics, second set (GLOSSARY: Pinned Metric, Home, Usual range): the two trend lines are Metrics with a long
-- history, so that both draw a usual range. Replaces the function of 20270829090000_demo_pins.sql; its callers (Demo Reset,
-- `seed.sql`, Docker's first start) stay. A demo already seeded with the first set is moved over once. Demo rows only,
-- `ziffr.demo_seed` on (rule 5).
create or replace function prototype_seed_home_pins() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
begin
  if not exists (select 1 from workspaces where id = demo) or not exists (select 1 from profiles where id = 'sara')
     or exists (select 1 from pinned_metrics where workspace_id = demo and person_id = 'sara') then
    return;
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);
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
  delete from pinned_metrics where workspace_id = 'd3e00000-0000-4000-8000-000000000001' and person_id = 'sara';
  perform prototype_seed_home_pins();
end $$;
