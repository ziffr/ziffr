-- One-off (GLOSSARY: Practice Workspace, Section): marks the Practice Workspaces once more. The first pass read the places from the
-- demo, which an upgrade had just refilled without the role dashboards, so "Finance monthly", "Sales monthly", "Weekly forecast
-- meeting", "Operations weekly", "Support weekly" and "People monthly" got none. practice-sections.ts now holds the places itself and
-- still changes only a dashboard with no Section, its original cards and no change since it was made.
update workspaces set practice_sections_due = true where practice_for is not null and importing_at is null and not practice_sections_due;

-- The demo of this Installation, where it holds those dashboards without Sections (the function sets `ziffr.demo_seed` itself).
select prototype_seed_sections();

-- A new copy takes only listed rows of a listed dashboard, so headings placed outside a Demo Reset are listed as the seed's.
insert into demo_seeded_rows (table_name, row_key)
select 'widgets', w.id::text from widgets w
join dashboards d on d.id = w.dashboard_id
join demo_seeded_rows s on s.table_name = 'dashboards' and s.row_key = d.id::text
where w.workspace_id = 'd3e00000-0000-4000-8000-000000000001' and w.template = 'section'
  and (d.name, w.title) in (
    ('Finance monthly', 'Result'), ('Finance monthly', 'Cash and costs'), ('Sales monthly', 'Closed'), ('Sales monthly', 'Coming'),
    ('Weekly forecast meeting', 'Will we make the quarter?'), ('Weekly forecast meeting', 'What could close it'),
    ('Weekly forecast meeting', 'How the forecast moved'), ('Operations weekly', 'Delivering'), ('Operations weekly', 'Production'),
    ('Support weekly', 'Right now'), ('Support weekly', 'Trend'), ('People monthly', 'Team'), ('People monthly', 'Keeping people'))
on conflict do nothing;
