-- Receiving from Microsoft Teams (spec 0076, ticket #1507; GLOSSARY: Connector). Every activity Microsoft sends the
-- bot is claimed once, before anything else is done with it, so a repeated one changes nothing. Only a hash of the
-- conversation's and the activity's ids is kept: no name, no address, nothing of the message. Rows are deleted after
-- 31 days. No workspace_id: an activity is claimed before any Workspace is known.
create table if not exists teams_activities (
  activity_key text primary key check (activity_key ~ '^[0-9a-f]{64}$'),
  received_at timestamptz not null default now()
);
create index if not exists teams_activities_received on teams_activities (received_at);
alter table teams_activities enable row level security;
revoke all on table teams_activities from public, anon, authenticated;
