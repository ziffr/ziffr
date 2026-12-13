-- The Organisation Log (spec 0114): what an Organisation Admin did for the Organisation, and what was done to its people, kept
-- apart from the Workspaces' Audit Logs because it belongs to the Organisation. Small facts only: a kind, who, whom, and counts
-- or Workspace names in `details`, never a Metric, a value or any content. The core writes it (writeOrganisationLog), nothing else.
create table organisation_log (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  kind text not null check (char_length(kind) between 1 and 60),
  -- Person ids, not names and no foreign key: a name is read from the profile when shown, so erasing a person takes their name
  -- out of the log at once, and the line stays as "a former person".
  actor_id text,
  subject_person_id text,
  workspace_id uuid references workspaces(id) on delete set null,
  details jsonb not null default '{}'::jsonb check (pg_column_size(details) <= 2000),
  created_at timestamptz not null default now()
);
create index on organisation_log (organisation_id, id desc);
alter table organisation_log enable row level security;
revoke all on table organisation_log from public, anon, authenticated;

-- Erasing a person (spec 0104): the ids stay as opaque text, names are never stored here.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_log', 'actor_id', 'kept', null),
  ('organisation_log', 'subject_person_id', 'kept', null);

-- Organisation tables have no demo rows; closed all the same, so the classification is complete.
insert into demo_closed_tables (table_name, reason) values
  ('organisation_log', 'The Organisation Log belongs to the Organisation, never to the demo.')
on conflict (table_name) do nothing;

-- It has a workspace_id (the Workspace a line is about, if any), so it gets the demo guard like every such table.
select attach_demo_guard('organisation_log');
