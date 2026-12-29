-- The "Connect your Google Sheet" and "Connect your Excel workbook" pages (spec 0145; GLOSSARY: Feed, Metric): the
-- Feed that sends a Workspace's numbers from each, and where each number stands (cell addresses by Metric id). No
-- secret and no value is kept here. Service role only: row level security on with no policy.
create table sheet_connections (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  tool text not null check (tool in ('google', 'excel')),
  feed_id text references feeds(person_id) on delete set null,
  cells jsonb not null default '{}'::jsonb check (jsonb_typeof(cells) = 'object' and octet_length(cells::text) <= 100000),
  created_at timestamptz not null default now(),
  primary key (workspace_id, tool)
);
alter table sheet_connections enable row level security;
revoke all on table sheet_connections from public, anon, authenticated;
insert into demo_closed_tables (table_name, reason) values
  ('sheet_connections', 'Where numbers stand in a Workspace''s spreadsheet; setting it up makes a Feed, which the demo refuses.');
select attach_demo_guard('sheet_connections');
