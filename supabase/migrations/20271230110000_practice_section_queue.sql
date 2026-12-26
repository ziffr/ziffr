-- One-off (GLOSSARY: Practice Workspace, Section): the Practice Workspaces made before the demo's dashboards had Sections. The core
-- works through this list once (practice-sections.ts, from the workspace-keys job) and takes each off it, so a Section somebody
-- removes later is never put back. It is a list and not an insert of the Sections, because a heading is sealed by the core.
create table practice_section_queue (
  workspace_id uuid primary key references workspaces(id) on delete cascade
);
alter table practice_section_queue enable row level security;
revoke all on table practice_section_queue from public, anon, authenticated;
grant all on table practice_section_queue to service_role;

insert into practice_section_queue (workspace_id) select id from workspaces where practice_for is not null and importing_at is null;

-- The Sections of the demo's "Goals" were placed by a migration, after the Demo Reset had listed the seed's rows. A new copy takes only
-- listed rows of that dashboard, so where no reset followed it would lack them: the four headings are listed as the seed's.
insert into demo_seeded_rows (table_name, row_key)
select 'widgets', w.id::text from widgets w
join dashboards d on d.id = w.dashboard_id
join demo_seeded_rows s on s.table_name = 'dashboards' and s.row_key = d.id::text
where w.workspace_id = 'd3e00000-0000-4000-8000-000000000001' and d.name = 'Goals' and w.template = 'section'
  and w.title in ('Where we stand', 'Needs attention', 'Over time', 'Each Goal')
on conflict do nothing;
