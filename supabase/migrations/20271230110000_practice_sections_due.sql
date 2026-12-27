-- One-off (GLOSSARY: Practice Workspace, Section): marks the Practice Workspaces made before the demo's dashboards had Sections. The
-- core works through them once (practice-sections.ts, from the workspace-keys job) and takes the mark off, so a Section somebody
-- removes later is never put back. A mark and not an insert of the Sections, because a heading is sealed by the core.
alter table workspaces add column practice_sections_due boolean not null default false;

update workspaces set practice_sections_due = true where practice_for is not null and importing_at is null;

-- The Sections of the demo's "Goals" were placed by a migration, after the Demo Reset had listed the seed's rows. A new copy takes only
-- listed rows of that dashboard, so where no reset followed it would lack them: the four headings are listed as the seed's.
insert into demo_seeded_rows (table_name, row_key)
select 'widgets', w.id::text from widgets w
join dashboards d on d.id = w.dashboard_id
join demo_seeded_rows s on s.table_name = 'dashboards' and s.row_key = d.id::text
where w.workspace_id = 'd3e00000-0000-4000-8000-000000000001' and d.name = 'Goals' and w.template = 'section'
  and w.title in ('Where we stand', 'Needs attention', 'Over time', 'Each Goal')
on conflict do nothing;
