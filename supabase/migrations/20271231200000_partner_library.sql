-- The Partner Library (GLOSSARY: Partner Library, Partner Kit; spec 0005 partner kits): the Starter Kit files a partner keeps
-- in its own Workspace, every version as it was added. Nothing here reaches a client by itself: a client gets a file only as
-- a Kit Offer. `workspace_id` is the partner's. Service role only. Additive.
create table partner_kits (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  pack_id text not null check (char_length(pack_id) between 3 and 100),
  name text not null check (char_length(name) between 1 and 200),
  added_at timestamptz not null default now(),
  unique (workspace_id, pack_id),
  unique (id, workspace_id)
);

create table partner_kit_versions (
  id uuid primary key default gen_random_uuid(),
  kit_id uuid not null,
  workspace_id uuid not null,
  version text not null check (char_length(version) between 5 and 20),
  -- The Starter Kit's file as added, never changed.
  file text not null check (octet_length(file) <= 1048576),
  added_by text references profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  unique (kit_id, version),
  foreign key (kit_id, workspace_id) references partner_kits (id, workspace_id) on delete cascade
);
create index partner_kit_versions_workspace on partner_kit_versions (workspace_id);

do $$
declare t text;
begin
  foreach t in array array['partner_kits', 'partner_kit_versions'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from public, anon, authenticated', t);
    perform attach_demo_guard(t);
    execute format('create trigger practice_refuses before insert or update on %I for each row execute function practice_refuses()', t);
  end loop;
end $$;

insert into demo_closed_tables (table_name, reason) values
  ('partner_kits', 'The demo is nobody''s partner (spec 0005).'),
  ('partner_kit_versions', 'The demo is nobody''s partner (spec 0005).')
on conflict (table_name) do nothing;

-- Erasing a person empties who added a version; the version stays, it is the Workspace's.
insert into person_references (table_name, column_name, treatment, erasing) values ('partner_kit_versions', 'added_by', 'erased', 'value');
