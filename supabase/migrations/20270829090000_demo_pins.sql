-- The demo's Pinned Metrics (GLOSSARY: Pinned Metric, Home, Rating): six Key numbers on Home with a visible mix of cards, two of
-- them Goals (Ratings), one bars (a sum), one gauge (a percentage with a Target) and two trend lines. A Practice Workspace copies the
-- demo Owner's pins (practice-copy.ts). The demo's table is closed to visits, so only this seed writes there. A seed function that the
-- Demo Reset, `seed.sql` and Docker's first start call after `prototype_seed_goals` (the reset's deletion of the demo's Metrics takes
-- the pins with it); running it again adds nothing. Demo rows only, `ziffr.demo_seed` on for this transaction (rule 5).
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
               (5, 'monthly-recurring-revenue'), (6, 'average-delivery-time')) as w(ord, slug)
  join metrics m on m.workspace_id = demo and m.slug = w.slug and m.archived_at is null;
end $$;
revoke execute on function prototype_seed_home_pins() from public, anon, authenticated;
grant execute on function prototype_seed_home_pins() to service_role;

-- Once for a demo that already exists.
select prototype_seed_home_pins();
