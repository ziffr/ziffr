-- Kit Connections and Kit Offers (GLOSSARY: Kit Connection, Kit Offer; spec 0005 partner kits, ticket T4). A client Workspace adds a
-- partner's Workspace by its Kit Code; the partner offers Starter Kit files; only the client installs them. No membership: a
-- connection lets nobody read anything of either Workspace. `workspace_id` is the client's (the partner's own in kit_codes).
-- Service role only. Additive.
create table kit_codes (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  code text not null unique check (code ~ '^[A-HJ-NP-Z2-9]{16}$')
);

create table kit_connections (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  partner_workspace_id uuid not null references workspaces(id) on delete cascade,
  added_by text references profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  unique (workspace_id, partner_workspace_id),
  unique (id, workspace_id),
  check (workspace_id <> partner_workspace_id)
);
create index kit_connections_partner on kit_connections (partner_workspace_id);

create table kit_offers (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null,
  workspace_id uuid not null,
  pack_id text not null check (char_length(pack_id) between 3 and 100),
  name text not null check (char_length(name) between 1 and 200),
  version text not null check (char_length(version) between 5 and 20),
  -- The Starter Kit's file as offered, never changed; dropped once the offer is decided or withdrawn.
  file text check (octet_length(file) <= 1048576),
  state text not null default 'open' check (state in ('open', 'accepted', 'declined', 'withdrawn')),
  offered_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (connection_id, workspace_id) references kit_connections (id, workspace_id) on delete cascade,
  check (state <> 'open' or file is not null)
);
create unique index kit_offers_one_open on kit_offers (connection_id, pack_id) where state = 'open';
create index kit_offers_connection on kit_offers (connection_id);
create index kit_offers_workspace on kit_offers (workspace_id, state);

-- Which Kit Connection's offer an install came from: only that connection's later offers may update it. Any other update of
-- the Starter Kit (an upload, the Marketplace) takes the mark away, so a partner never takes over what it did not put there.
alter table pack_installs add column kit_connection_id uuid references kit_connections(id) on delete set null;
create function pack_install_leaves_kit_connection() returns trigger language plpgsql as $$
begin
  new.kit_connection_id := null;
  return new;
end $$;
create trigger pack_install_leaves_kit_connection before update of version on pack_installs
  for each row execute function pack_install_leaves_kit_connection();

-- Installing and updating from an offer: the ordinary step and the new mark in one transaction, under the same lock as any
-- other install, so no upload can slip between the check of the mark and setting it (ZF4K1: not this connection's to do).
create function install_pack_from_kit(
  p_connection uuid, p_workspace uuid, p_by text, p_install jsonb, p_catalog jsonb, p_templates jsonb, p_designs jsonb, p_themes jsonb, p_looks jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  made jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform 1 from kit_connections where id = p_connection and workspace_id = p_workspace for share;
  if not found then raise exception 'The Kit Connection has ended.' using errcode = 'ZF4K1'; end if;
  made := install_pack_with_looks(p_workspace, p_by, p_install, p_catalog, p_templates, p_designs, p_themes, p_looks);
  update pack_installs set kit_connection_id = p_connection where id = (made->>'id')::bigint and workspace_id = p_workspace;
  return made;
end $$;

create function update_pack_from_kit(p_connection uuid, p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
  returns jsonb language plpgsql security definer set search_path = public as $$
declare
  done jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform 1 from pack_installs where id = p_install and workspace_id = p_workspace and kit_connection_id = p_connection for update;
  if not found then raise exception 'Not installed from this Kit Connection.' using errcode = 'ZF4K1'; end if;
  done := update_pack_with_looks(p_workspace, p_install, p_by, p_install_row, p_ops);
  update pack_installs set kit_connection_id = p_connection where id = p_install and workspace_id = p_workspace;
  return done;
end $$;

revoke all on function install_pack_from_kit(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function update_pack_from_kit(uuid, uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function install_pack_from_kit(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function update_pack_from_kit(uuid, uuid, bigint, text, jsonb, jsonb) to service_role;

do $$
declare t text;
begin
  foreach t in array array['kit_codes', 'kit_connections', 'kit_offers'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from public, anon, authenticated', t);
    perform attach_demo_guard(t);
    -- A Practice or Showcase Workspace lets nobody in from outside, and offers nothing.
    execute format('create trigger practice_refuses before insert or update on %I for each row execute function practice_refuses()', t);
  end loop;
end $$;

insert into demo_closed_tables (table_name, reason) values
  ('kit_codes', 'The demo is nobody''s partner (spec 0005).'),
  ('kit_connections', 'The demo connects to no partner (spec 0005).'),
  ('kit_offers', 'The demo is offered no Starter Kits (spec 0005).')
on conflict (table_name) do nothing;

-- Erasing a person empties who added a connection; the connection stays, it is the Workspace's.
insert into person_references (table_name, column_name, treatment, erasing) values ('kit_connections', 'added_by', 'erased', 'value');
