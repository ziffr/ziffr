-- Connecting a Microsoft Teams organisation (spec 0076, ticket #1508; GLOSSARY: Connector). An Owner or Admin makes a
-- one-time code and sends it to the Installation's bot; the organisation the message names is then stored for the
-- Workspace. Installing the app tells Ziffr a few ids, kept here until the organisation is connected. Server-only like
-- every table: RLS without a policy, and no rights for a browser.

-- The organisation (Microsoft's id for it) a Workspace is connected to. One organisation may be connected to several
-- Workspaces, so it is not unique.
create table teams_connections (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  tenant_id text not null check (tenant_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  connected_by text references profiles(id) on delete set null,
  connected_at timestamptz not null default now()
);
create index teams_connections_tenant on teams_connections (tenant_id);

-- A code waiting to be sent to the bot: only its hash, for the person who made it in that Workspace. A new one ends
-- the last; it works once and for ten minutes.
create table teams_connect_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (workspace_id, person_id)
);

-- What installing the app told Ziffr, and nothing else of the message or the person: the organisation, the person's
-- Teams id, their private conversation with the bot and the service address the request's token named. Of no
-- Workspace. Removing the app deletes the row; while no Workspace is connected to the organisation it lives at most
-- 90 days.
create table teams_installs (
  tenant_id text not null check (tenant_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  conversation_id text not null check (char_length(conversation_id) between 1 and 500),
  teams_user_id text not null check (char_length(teams_user_id) between 1 and 200),
  service_url text not null check (char_length(service_url) between 1 and 500),
  kept_from timestamptz not null default now(),
  primary key (tenant_id, conversation_id)
);
create index teams_installs_kept on teams_installs (kept_from);

alter table teams_connections enable row level security;
revoke all on table teams_connections from public, anon, authenticated;
alter table teams_connect_codes enable row level security;
revoke all on table teams_connect_codes from public, anon, authenticated;
alter table teams_installs enable row level security;
revoke all on table teams_installs from public, anon, authenticated;

-- The demo connects nothing (spec 0051).
select attach_demo_guard('public.teams_connections');
select attach_demo_guard('public.teams_connect_codes');
insert into demo_closed_tables (table_name, reason) values
  ('teams_connections', 'The demo connects no Microsoft Teams organisation (spec 0076).'),
  ('teams_connect_codes', 'The demo connects no Microsoft Teams organisation (spec 0076).')
  on conflict (table_name) do nothing;

-- A Practice Workspace connects nothing either (spec 0063): Teams is no way to oneself, so no allowance names these.
create trigger practice_refuses before insert or update on teams_connections for each row execute function practice_refuses();
create trigger practice_refuses before insert or update on teams_connect_codes for each row execute function practice_refuses();

-- When the last Workspace lets an organisation go (disconnected, connected elsewhere, or deleted), its 90 days begin
-- anew.
create function teams_installs_unconnected() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.tenant_id = old.tenant_id then return null; end if;
  update teams_installs set kept_from = now()
    where tenant_id = old.tenant_id and not exists (select 1 from teams_connections c where c.tenant_id = old.tenant_id);
  return null;
end $$;
create trigger teams_installs_unconnected after delete or update of tenant_id on teams_connections
  for each row execute function teams_installs_unconnected();

-- The job's pruning: what is older than the time given and belongs to an organisation no Workspace is connected to.
create function prune_teams_installs(p_before timestamptz) returns void language sql security definer set search_path = public as $$
  delete from teams_installs i
    where i.kept_from < p_before and not exists (select 1 from teams_connections c where c.tenant_id = i.tenant_id)
$$;

revoke execute on function teams_installs_unconnected(), prune_teams_installs(timestamptz) from public, anon, authenticated;
grant execute on function prune_teams_installs(timestamptz) to service_role;
