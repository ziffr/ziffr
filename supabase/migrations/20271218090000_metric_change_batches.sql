-- Changing many Metrics at once (spec 0138, ticket #3695): what a person's LAST batch changed, so it can be undone once and
-- redone once. One row per person and Workspace, replaced by their next batch. `record` is sealed with the Workspace Key
-- (it can hold Tag names). Written and read by the core only.
create table metric_change_batches (
  workspace_id uuid not null references workspaces (id) on delete cascade,
  person_id text not null references profiles (id) on delete cascade,
  batch integer not null,
  state text not null check (state in ('applied', 'undone', 'redone')),
  record text not null,
  created_at timestamptz not null default now(),
  primary key (workspace_id, person_id)
);
alter table metric_change_batches enable row level security;
revoke all on table metric_change_batches from public, anon, authenticated;
select attach_demo_guard('metric_change_batches');
insert into person_references (table_name, column_name, treatment, erasing)
values ('metric_change_batches', 'person_id', 'erased', 'row');
insert into demo_closed_tables (table_name, reason)
values ('metric_change_batches', 'The demo changes no Metrics in bulk.') on conflict (table_name) do nothing;
