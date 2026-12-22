-- A Metric can be a Hierarchy cell (spec 0131): ordinary reads leave it out, so thousands of cells slow no other page.
alter table public.metrics add column hierarchy_cell boolean not null default false;
-- Both halves are read by Workspace: the ordinary Metrics by every list, the cells by the Hierarchy.
create index metrics_ordinary_idx on public.metrics (workspace_id, id) where not hierarchy_cell;
