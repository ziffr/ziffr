-- Remote Clients (GLOSSARY: Remote Client; spec 0005 partner kits, ticket T18): a partner's clients on other Installations,
-- each held by its address and an Access Key of the scope kits:offer that the client gave. The key is sealed by the app
-- before it gets here. `offers` is what that key last told: the partner's own offers and their state, nothing else.
-- `workspace_id` is the partner's. Service role only. Additive.
create table partner_remote_clients (
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  origin text not null check (origin like 'https://%' and char_length(origin) <= 300),
  sealed_key text not null check (char_length(sealed_key) <= 1000),
  offers jsonb not null default '[]'::jsonb check (jsonb_typeof(offers) = 'array' and octet_length(offers::text) <= 262144),
  problem text check (problem in ('key_refused', 'unreachable', 'refused')),
  checked_at timestamptz,
  added_by text references profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  unique (workspace_id, name)
);

-- How many calls a partner's Workspace has sent to other Installations today, so nobody can use it to flood or probe.
create table partner_remote_calls (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  day date not null,
  calls int not null
);

-- Takes one of today's calls; false once p_cap are used. One statement, so calls at the same time cannot pass the cap.
create function partner_remote_call_take(p_workspace uuid, p_cap int) returns boolean
language plpgsql security definer set search_path = public as $$
declare taken int;
begin
  insert into partner_remote_calls as c (workspace_id, day, calls) values (p_workspace, (now() at time zone 'utc')::date, 1)
  on conflict (workspace_id) do update set
    day = excluded.day,
    calls = case when c.day = excluded.day then c.calls + 1 else 1 end
    where c.day <> excluded.day or c.calls < p_cap
  returning calls into taken;
  return taken is not null;
end $$;
revoke all on function partner_remote_call_take(uuid, int) from public, anon, authenticated;
grant execute on function partner_remote_call_take(uuid, int) to service_role;

do $$
declare t text;
begin
  foreach t in array array['partner_remote_clients', 'partner_remote_calls'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from public, anon, authenticated', t);
    perform attach_demo_guard(t);
    execute format('create trigger practice_refuses before insert or update on %I for each row execute function practice_refuses()', t);
  end loop;
end $$;

insert into demo_closed_tables (table_name, reason) values
  ('partner_remote_clients', 'The demo is nobody''s partner (spec 0005).'),
  ('partner_remote_calls', 'The demo is nobody''s partner (spec 0005).')
on conflict (table_name) do nothing;

-- Erasing a person empties who added a client; the client stays, it is the Workspace's.
insert into person_references (table_name, column_name, treatment, erasing) values ('partner_remote_clients', 'added_by', 'erased', 'value');
