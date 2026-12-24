-- One writer of the Installation's figures per Workspace at a time (#2348): the fill, or a hand-over that deletes them.
-- Without it a fill already running writes after the delete. A claim left by a run that died lapses (the core removes it).
create table operations_figures_claims (
  workspace_id uuid primary key references workspaces (id) on delete cascade,
  claimed_at timestamptz not null default now()
);
alter table operations_figures_claims enable row level security;
revoke all on operations_figures_claims from anon, authenticated;
grant select, insert, delete on operations_figures_claims to service_role;
