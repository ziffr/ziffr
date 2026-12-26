-- Sections (GLOSSARY: Section) on the demo dashboards. One function places every card under its heading; it is called here for the Installations that
-- have the demo, and by the Demo Reset, `seed.sql` and Docker's first start once the dashboards exist (the roles' dashboards are made by the reset in the
-- application, so no earlier seed function could carry this). A dashboard is changed only while it holds exactly the cards listed, each named by its
-- kind and first Metric, and no Section yet: running it again changes nothing, and no card is added or removed. Demo rows are written, so
-- `ziffr.demo_seed` is on for this transaction (rule 5).
create or replace function prototype_seed_sections() returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  d record;
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  -- Dashboard, kind ('section' or the card's), heading or first Metric's slug (none: ''), place and size, and whether a Section starts folded.
  create temporary table demo_section_places (dashboard text, template text, key text, x int, y int, w int, h int, folded boolean) on commit drop;
  insert into demo_section_places values
    ('Goals', 'section', 'Where we stand', 0, 0, 12, 1, false),
    ('Goals', 'goals-overview', '', 0, 1, 6, 8, false),
    ('Goals', 'goals-changes', '', 6, 1, 6, 8, false),
    ('Goals', 'section', 'Needs attention', 0, 9, 12, 1, false),
    ('Goals', 'goals-below-target', '', 0, 10, 6, 8, false),
    ('Goals', 'goals-check-ins', '', 6, 10, 6, 8, false),
    ('Goals', 'section', 'Over time', 0, 18, 12, 1, false),
    ('Goals', 'goals-then-now', '', 0, 19, 6, 8, false),
    ('Goals', 'goals-heatmap', '', 6, 19, 6, 8, false),
    ('Goals', 'section', 'Each Goal', 0, 27, 12, 1, true),
    ('Goals', 'goal', 'team-health-check', 0, 28, 4, 6, false),
    ('Goals', 'goal', 'project-confidence', 4, 28, 4, 6, false),
    ('Goals', 'goal', 'sprint-goal-met', 8, 28, 4, 6, false),
    ('Goals', 'goal', 'customer-satisfaction', 0, 34, 4, 6, false),
    ('Goals', 'goal', 'onboarding-experience', 4, 34, 4, 6, false),
    ('Monthly overview', 'section', 'This month', 0, 0, 12, 1, false),
    ('Monthly overview', 'number', 'revenue', 0, 1, 3, 4, false),
    ('Monthly overview', 'number', 'margin', 3, 1, 3, 4, false),
    ('Monthly overview', 'gauge', 'cost', 6, 1, 3, 4, false),
    ('Monthly overview', 'number', 'support-tickets', 9, 1, 3, 4, false),
    ('Monthly overview', 'section', 'Detail', 0, 5, 12, 1, false),
    ('Monthly overview', 'line', 'cost', 0, 6, 8, 7, false),
    ('Monthly overview', 'table', 'revenue', 8, 6, 4, 7, false),
    ('Finance monthly', 'section', 'Result', 0, 0, 12, 1, false),
    ('Finance monthly', 'number', 'revenue', 0, 1, 4, 4, false),
    ('Finance monthly', 'gauge', 'gross-margin', 4, 1, 4, 4, false),
    ('Finance monthly', 'number', 'net-result', 8, 1, 4, 4, false),
    ('Finance monthly', 'line', 'revenue', 0, 5, 12, 6, false),
    ('Finance monthly', 'section', 'Cash and costs', 0, 11, 12, 1, false),
    ('Finance monthly', 'number', 'cash', 0, 12, 6, 4, false),
    ('Finance monthly', 'number', 'overdue-invoices', 6, 12, 6, 4, false),
    ('Finance monthly', 'bars', 'operating-costs', 0, 16, 12, 6, false),
    ('Sales monthly', 'section', 'Closed', 0, 0, 12, 1, false),
    ('Sales monthly', 'number', 'deals-won', 0, 1, 4, 4, false),
    ('Sales monthly', 'number', 'won-value', 4, 1, 4, 4, false),
    ('Sales monthly', 'gauge', 'win-rate', 8, 1, 4, 4, false),
    ('Sales monthly', 'line', 'won-value', 0, 5, 8, 6, false),
    ('Sales monthly', 'number', 'sales-cycle', 8, 5, 4, 6, false),
    ('Sales monthly', 'section', 'Coming', 0, 11, 12, 1, false),
    ('Sales monthly', 'number', 'pipeline-value', 0, 12, 4, 6, false),
    ('Sales monthly', 'bars', 'new-leads', 4, 12, 8, 6, false),
    ('Weekly forecast meeting', 'section', 'Will we make the quarter?', 0, 0, 12, 1, false),
    ('Weekly forecast meeting', 'number', 'team-commit', 0, 1, 3, 4, false),
    ('Weekly forecast meeting', 'number', 'quota', 3, 1, 3, 4, false),
    ('Weekly forecast meeting', 'number', 'commit-gap', 6, 1, 3, 4, false),
    ('Weekly forecast meeting', 'number', 'team-closed', 9, 1, 3, 4, false),
    ('Weekly forecast meeting', 'progress', 'commit-north', 0, 5, 12, 4, false),
    ('Weekly forecast meeting', 'section', 'What could close it', 0, 9, 12, 1, false),
    ('Weekly forecast meeting', 'number', 'team-best-case', 0, 10, 4, 4, false),
    ('Weekly forecast meeting', 'number', 'team-pipeline', 4, 10, 4, 4, false),
    ('Weekly forecast meeting', 'number', 'coverage', 8, 10, 4, 4, false),
    ('Weekly forecast meeting', 'section', 'How the forecast moved', 0, 14, 12, 1, true),
    ('Weekly forecast meeting', 'line', 'commit-share', 0, 15, 12, 6, false),
    ('Weekly forecast meeting', 'line', 'team-commit', 0, 21, 6, 6, false),
    ('Weekly forecast meeting', 'line', 'team-best-case', 6, 21, 6, 6, false),
    ('Weekly forecast meeting', 'line', 'coverage', 0, 27, 12, 7, false),
    ('Operations weekly', 'section', 'Delivering', 0, 0, 12, 1, false),
    ('Operations weekly', 'number', 'orders-shipped-weekly', 0, 1, 4, 4, false),
    ('Operations weekly', 'gauge', 'on-time', 4, 1, 4, 4, false),
    ('Operations weekly', 'number', 'backlog', 8, 1, 4, 4, false),
    ('Operations weekly', 'line', 'orders-shipped-weekly', 0, 5, 12, 6, false),
    ('Operations weekly', 'section', 'Production', 0, 11, 12, 1, false),
    ('Operations weekly', 'gauge', 'defect-rate', 0, 12, 6, 4, false),
    ('Operations weekly', 'number', 'downtime', 6, 12, 6, 4, false),
    ('Operations weekly', 'bars', 'output', 0, 16, 12, 6, false),
    ('Support weekly', 'section', 'Right now', 0, 0, 12, 1, false),
    ('Support weekly', 'number', 'open-tickets', 0, 1, 3, 4, false),
    ('Support weekly', 'number', 'first-response', 3, 1, 3, 4, false),
    ('Support weekly', 'gauge', 'csat', 6, 1, 3, 4, false),
    ('Support weekly', 'number', 'old-tickets', 9, 1, 3, 4, false),
    ('Support weekly', 'section', 'Trend', 0, 5, 12, 1, false),
    ('Support weekly', 'line', 'open-tickets', 0, 6, 6, 6, false),
    ('Support weekly', 'line', 'first-response', 6, 6, 6, 6, false),
    ('Support weekly', 'bars', 'support-tickets-weekly', 0, 12, 6, 6, false),
    ('Support weekly', 'bars', 'tickets-closed', 6, 12, 6, 6, false),
    ('People monthly', 'section', 'Team', 0, 0, 12, 1, false),
    ('People monthly', 'number', 'headcount', 0, 1, 4, 4, false),
    ('People monthly', 'number', 'hires', 4, 1, 4, 4, false),
    ('People monthly', 'number', 'open-roles', 8, 1, 4, 4, false),
    ('People monthly', 'line', 'headcount', 0, 5, 12, 6, false),
    ('People monthly', 'section', 'Keeping people', 0, 11, 12, 1, false),
    ('People monthly', 'number', 'leavers', 0, 12, 4, 4, false),
    ('People monthly', 'number', 'attrition-rate', 4, 12, 4, 4, false),
    ('People monthly', 'gauge', 'absence-rate', 8, 12, 4, 4, false),
    ('People monthly', 'bars', 'leavers', 0, 16, 12, 6, false);

  for d in
    select b.id, b.name, b.owner_id from dashboards b
    where b.workspace_id = demo and b.name in (select p.dashboard from demo_section_places p)
  loop
    -- Every card has its place and every place its card.
    continue when exists (
      select 1 from (select g.template, coalesce((select m.slug from metrics m where m.workspace_id = demo and m.id = g.metric_ids[1]), '') as key
                     from widgets g where g.workspace_id = demo and g.dashboard_id = d.id) have
      full join (select p.template, p.key from demo_section_places p where p.dashboard = d.name and p.template <> 'section') want
        on want.template = have.template and want.key = have.key
      where have.template is null or want.template is null);
    continue when (select count(*) from widgets g where g.workspace_id = demo and g.dashboard_id = d.id)
      <> (select count(*) from demo_section_places p where p.dashboard = d.name and p.template <> 'section');

    update widgets g set x = p.x, y = p.y, w = p.w, h = p.h
    from demo_section_places p
    where g.workspace_id = demo and g.dashboard_id = d.id and p.dashboard = d.name and p.template = g.template
      and p.key = coalesce((select m.slug from metrics m where m.workspace_id = demo and m.id = g.metric_ids[1]), '');

    insert into widgets (workspace_id, owner_id, dashboard_id, saved, title, template, metric_ids, settings, x, y, w, h)
    select demo, d.owner_id, d.id, false, p.key, 'section', '{}'::int[], case when p.folded then '{"sectionFolded":true}'::jsonb else '{}'::jsonb end, p.x, p.y, p.w, p.h
    from demo_section_places p where p.dashboard = d.name and p.template = 'section'
    order by p.y;
  end loop;
  drop table demo_section_places;
end $$;

revoke execute on function prototype_seed_sections() from public, anon, authenticated;
grant execute on function prototype_seed_sections() to service_role;

select prototype_seed_sections();

-- The Calm number cards (20271227090000_demo_calm_number_cards.sql) are those of the top row, which now stands below the first
-- heading. `seed.sql`, Docker's first start and the Demo Reset place the Sections before they call this.
create or replace function prototype_seed_calm_cards() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  update widgets w set settings = w.settings || '{"numberLook":"calm"}'::jsonb
    where w.workspace_id = demo and w.template = 'number' and w.dashboard_id is not null and not w.settings ? 'numberLook'
      and (w.y = 0 or (w.y = 1 and exists (select 1 from widgets s where s.dashboard_id = w.dashboard_id and s.template = 'section' and s.y = 0)));
end $$;
