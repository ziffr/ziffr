-- The automation flows of a Starter Kit installed from the Marketplace (GLOSSARY: Starter Kit; spec 0142, #3823): kept
-- so that an Owner or Admin can read their report again and download them. Ziffr never runs them and holds no
-- credential for them. Checked by the app before they are written. Service role only. Additive.
create table pack_flows (
  id uuid not null default gen_random_uuid() unique,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  pack_id text not null check (char_length(pack_id) between 3 and 100),
  -- Null for a Starter Kit of several Workspaces, whose flows stay with the first one it made.
  install_id bigint references pack_installs(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  version text not null check (char_length(version) between 5 and 20),
  -- [{"file": "name.json", "text": "...", "hash": "<sha-256 of what is installed>"}]
  flows jsonb not null check (jsonb_typeof(flows) = 'array' and octet_length(flows::text) <= 4194304),
  added_at timestamptz not null default now(),
  primary key (workspace_id, pack_id)
);
create index on pack_flows (install_id);

alter table pack_flows enable row level security;
revoke all on table pack_flows from public, anon, authenticated;
select attach_demo_guard('pack_flows');
insert into demo_closed_tables (table_name, reason) values ('pack_flows', 'The demo installs no Starter Kit with flows (spec 0142).')
on conflict (table_name) do nothing;
