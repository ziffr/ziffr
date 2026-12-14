-- Metric Set (issue #2845; GLOSSARY: Metric Set): the Metrics a Dashboard holds as the starting list for its new
-- widgets. A row only says "this Dashboard's set names this Metric"; it grants no sight. Who may see each Metric is
-- decided when it is read, and a Widget keeps a list of its own. Offered Metrics are not taken (the core refuses them).
-- Service role only: row level security stays on with no policies.
create table dashboard_metrics (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  dashboard_id bigint not null references dashboards(id) on delete cascade,
  metric_id bigint not null references metrics(id) on delete cascade,
  -- The place in the set, counting from 0.
  position int not null check (position >= 0 and position < 50),
  created_at timestamptz not null default now(),
  primary key (dashboard_id, metric_id)
);
create index dashboard_metrics_metric_idx on dashboard_metrics (metric_id);
alter table dashboard_metrics enable row level security;
-- Read-only in the demo: saving a Metric Set is refused there.
insert into demo_closed_tables (table_name, reason) values
  ('dashboard_metrics', 'A Metric Set is changed by signed-in editors only; the demo is read-only here.')
on conflict (table_name) do nothing;
select attach_demo_guard('dashboard_metrics');
