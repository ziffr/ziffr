-- The "Connect your GitHub repository" page (spec 0144; GLOSSARY: Starter Kit, Feed): which repository a Workspace
-- follows, and the Feed that sends its numbers. One repository per Workspace. No secret is kept here: the Feed Key is
-- kept as every key, and the GitHub tokens stay in GitHub. Service role only: row level security on with no policy.
create table github_connections (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  repository text not null check (char_length(repository) <= 201),
  feed_id text references feeds(person_id) on delete set null,
  created_at timestamptz not null default now()
);
alter table github_connections enable row level security;
revoke all on table github_connections from public, anon, authenticated;
insert into demo_closed_tables (table_name, reason) values
  ('github_connections', 'Which GitHub repository a Workspace follows; setting one up makes a Feed, which the demo refuses.');
select attach_demo_guard('github_connections');
