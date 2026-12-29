-- "Connect your GitHub repository" without a secret (spec 0144; GLOSSARY: Feed, Feed Key): the repository proves itself
-- with GitHub's signed identity and is handed a short-lived pass for its own Feed. Service role only, as the table.
alter table github_connections
  -- What a GitHub token must be made for: unguessable per connection, so another Workspace naming the same repository gets nothing.
  add column audience text unique check (char_length(audience) <= 200),
  -- GitHub's id of the repository, kept from the first proof: a name taken over by somebody else no longer counts.
  add column repository_id bigint,
  -- The Feed Key the passes act as. Its secret was thrown away when it was made; revoking it stops the repository.
  add column key_id bigint references access_keys(id) on delete set null,
  add column last_run_at timestamptz;

-- Only a hash of a pass is kept. `jti` is GitHub's id of the proof, so one proof is good for one pass.
create table github_passes (
  hash text primary key,
  jti text not null unique check (char_length(jti) <= 128),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key_id bigint not null references access_keys(id) on delete cascade,
  expires_at timestamptz not null
);
create index on github_passes (workspace_id);
create index on github_passes (key_id);
alter table github_passes enable row level security;
revoke all on table github_passes from public, anon, authenticated;
insert into demo_closed_tables (table_name, reason) values
  ('github_passes', 'A repository''s short-lived pass for its Feed; the demo has no Feeds of its own and no keys.');
select attach_demo_guard('github_passes');
