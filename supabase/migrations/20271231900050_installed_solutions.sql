-- Installed solutions (GLOSSARY: Kit Solution, Kit Workspace, Starter Kit): a Starter Kit that sets up several Workspaces, and
-- which Workspaces belong to one installation of it. Written and read by the core only (service role). Additive.

-- `workspace_id` is the Workspace it was installed from: the record stays when that one is deleted. A row in state
-- 'installing' is the claim that keeps two installs of one kit from running beside each other; it goes if the install fails.
create table solution_installs (
  id bigint generated always as identity primary key,
  workspace_id uuid references workspaces(id) on delete set null,
  pack_id text not null check (char_length(pack_id) between 3 and 100),
  version text not null check (char_length(version) between 5 and 20),
  name text not null check (char_length(name) between 1 and 200),
  state text not null default 'installing' check (state in ('installing', 'installed')),
  installed_by text references profiles(id) on delete set null,
  installed_at timestamptz not null default now()
);
create unique index solution_installs_once on solution_installs (workspace_id, pack_id);

create table solution_workspaces (
  solution_id bigint not null references solution_installs(id) on delete cascade,
  workspace_id uuid not null unique references workspaces(id) on delete cascade,
  kit_key text not null check (char_length(kit_key) between 1 and 60),
  primary key (solution_id, workspace_id)
);
create index solution_workspaces_workspace on solution_workspaces (workspace_id);

alter table solution_installs enable row level security;
alter table solution_workspaces enable row level security;
revoke all on table solution_installs, solution_workspaces from public, anon, authenticated;
select attach_demo_guard('solution_installs');
select attach_demo_guard('solution_workspaces');
insert into demo_closed_tables (table_name, reason) values
  ('solution_installs', 'The demo installs no Starter Kit that makes Workspaces.'),
  ('solution_workspaces', 'The demo installs no Starter Kit that makes Workspaces.')
on conflict (table_name) do nothing;
