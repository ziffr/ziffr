-- One-button usage set-up (#2348): which Feed the nightly clock fills from the usage totals, for whom, and which of the
-- Feed's Metrics takes which figure. No values and no names are kept here; the values live on the Metrics as any Feed's.
-- One per Workspace and kind, so a double click cannot make two. Written and read only by the core, with the service role.
create table usage_set_ups (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('operations', 'workspace')),
  -- Whose rights the nightly fill re-checks; without them nothing is filled. Gone with the person.
  set_up_by text not null references profiles(id) on delete cascade,
  -- Null only while a set-up is being made (the row is its claim). Deleting the Feed switches the filling off.
  feed_person_id text references profiles(id) on delete cascade,
  dashboard_id bigint,
  -- Metric id to figure name.
  figures jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (workspace_id, kind)
);
alter table usage_set_ups enable row level security;
revoke all on table usage_set_ups from public, anon, authenticated;

insert into person_references (table_name, column_name, treatment, erasing) values
  ('usage_set_ups', 'set_up_by', 'erased', 'row'),
  ('usage_set_ups', 'feed_person_id', 'not_a_person', null);

insert into demo_closed_tables (table_name, reason) values
  ('usage_set_ups', 'The demo has no nightly filling and no Installation Admin, so nothing is set up there.')
on conflict (table_name) do nothing;
select attach_demo_guard('usage_set_ups');
-- Showcase and Practice Workspaces hold made-up numbers: real totals never go there.
create trigger practice_refuses before insert or update on usage_set_ups for each row execute function practice_refuses();
