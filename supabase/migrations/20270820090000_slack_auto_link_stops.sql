-- A person who disconnected their own Slack account (Connectors, "Disconnect my Slack account") is not found on Slack
-- by their email address again until they link an account themselves with a code. One row per Workspace and person;
-- written, read and removed by the core (service role) only.
create table slack_auto_link_stops (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  stopped_at timestamptz not null default now(),
  primary key (workspace_id, person_id)
);
alter table slack_auto_link_stops enable row level security;
revoke all on table slack_auto_link_stops from public, anon, authenticated;
