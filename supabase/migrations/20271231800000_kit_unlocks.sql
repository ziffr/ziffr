-- Unlock Numbers and Unlock Codes of priced partner solutions (spec 0006). One number per kit and set of Workspaces (the
-- Workspaces one installed solution spans). Service role only. Additive.
create table kit_unlocks (
  id uuid primary key default gen_random_uuid(),
  number text not null unique check (number ~ '^ZF(-[2-9A-HJKMNP-TV-Z]{4}){4}$'),
  kit_id text not null check (kit_id ~ '^[a-z0-9][a-z0-9-]{0,38}/[a-z0-9][a-z0-9-]{0,59}$'),
  created_at timestamptz not null default now(),
  code text check (char_length(code) <= 600),
  code_entered_at timestamptz,
  unique (id, kit_id)
);

create table kit_unlock_workspaces (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kit_id text not null,
  unlock_id uuid not null,
  primary key (workspace_id, kit_id),
  foreign key (unlock_id, kit_id) references kit_unlocks(id, kit_id) on delete cascade
);
create index kit_unlock_workspaces_unlock on kit_unlock_workspaces (unlock_id);

alter table kit_unlocks enable row level security;
alter table kit_unlock_workspaces enable row level security;
revoke all on table kit_unlocks, kit_unlock_workspaces from public, anon, authenticated;

-- A number whose last Workspace is gone goes with it.
create function kit_unlock_without_workspace() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from kit_unlocks u where u.id = old.unlock_id and not exists (select 1 from kit_unlock_workspaces w where w.unlock_id = u.id);
  return old;
end $$;
create trigger kit_unlock_without_workspace after delete on kit_unlock_workspaces
  for each row execute function kit_unlock_without_workspace();

-- A number is made once, for one kit: neither changes afterwards.
create function kit_unlock_fixed() returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'The number and kit of an unlock row cannot be changed.';
end $$;
create trigger kit_unlock_fixed before update of number, kit_id on kit_unlocks
  for each row when (new.number is distinct from old.number or new.kit_id is distinct from old.kit_id)
  execute function kit_unlock_fixed();

-- The Workspace's unlock row for a kit, made with the offered number the first time; one at a time per Workspace.
create function kit_unlock_for(p_workspace uuid, p_kit text, p_number text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  found_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-kit-unlock:' || p_workspace::text));
  select unlock_id into found_id from kit_unlock_workspaces where workspace_id = p_workspace and kit_id = p_kit;
  if found_id is null then
    insert into kit_unlocks (number, kit_id) values (p_number, p_kit) returning id into found_id;
    insert into kit_unlock_workspaces (workspace_id, kit_id, unlock_id) values (p_workspace, p_kit, found_id);
  end if;
  return found_id;
end $$;

revoke all on function kit_unlock_without_workspace() from public, anon, authenticated;
revoke all on function kit_unlock_fixed() from public, anon, authenticated;
revoke all on function kit_unlock_for(uuid, text, text) from public, anon, authenticated;
grant execute on function kit_unlock_for(uuid, text, text) to service_role;

-- Closed to the demo, like every table with a workspace.
select attach_demo_guard('kit_unlock_workspaces');
insert into demo_closed_tables (table_name, reason) values
  ('kit_unlock_workspaces', 'The demo installs no kit, so it has no unlock number.'),
  ('kit_unlocks', 'The demo installs no kit, so it has no unlock number.');
