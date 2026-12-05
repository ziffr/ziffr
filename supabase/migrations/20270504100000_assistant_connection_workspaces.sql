-- One Assistant Connection for several Workspaces (spec 0089, ticket 1; GLOSSARY: Assistant Connection, Access Key).
-- A connection is a parent row with one Access Key of the kind `assistant` per ticked Workspace under it, so every
-- rule that hangs on a key (membership, scopes, end date, revocation, the Access Log, Trial Limits) stays per key and
-- unchanged. A key with no connection_id is a connection as made before this migration and stays as it is. Adds only.
--
-- The table is the person's alone and has no workspace_id: no Workspace's listing can reach it. It refers to the
-- person (profiles) and the client only. Deliberately NO foreign key to memberships or workspaces: a table with keys
-- to both would become a way between them for the embed `memberships -> workspaces!inner` (PostgREST then cannot tell
-- the paths apart). `default_workspace_id` is a plain id, checked by the functions below. Row Level Security is on
-- with no policy and no browser role has a grant: written and read by the core only (service role). The demo has
-- none: nothing here is written for the demo Workspace, which the functions refuse.
create table assistant_connections (
  id uuid primary key default gen_random_uuid(),
  person_id text not null references profiles(id) on delete cascade,
  -- Restrict: a connection ends by being revoked, never by its registration going away.
  oauth_client_id text not null references oauth_clients(id) on delete restrict,
  -- The Workspace a read uses when it names none; null when none (it empties when that Workspace's key ends).
  default_workspace_id uuid,
  -- One end date for the whole connection, copied to each key so every check of a key's end date stays true.
  expires_on date not null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index on assistant_connections (person_id) where revoked_at is null;
alter table assistant_connections enable row level security;
revoke all on table assistant_connections from public, anon, authenticated;

-- Erasing a person (spec 0071) deletes their connections; the tokens and codes of a connection go with it.
insert into person_references (table_name, column_name, treatment, erasing) values ('assistant_connections', 'person_id', 'erased', 'row');

-- The key's connection. Null is an Access Key, or an assistant's key made before this migration, as today. Set null:
-- a key a recording still names stays, revoked, when its person is erased.
alter table access_keys add column connection_id uuid references assistant_connections(id) on delete set null;
alter table access_keys add constraint access_keys_connection_is_an_assistants check (connection_id is null or kind = 'assistant');
create index on access_keys (connection_id) where connection_id is not null;

-- Tokens and codes belong to a connection or to a single key, never both and never neither.
alter table assistant_tokens alter column access_key_id drop not null;
alter table assistant_tokens add column connection_id uuid references assistant_connections(id) on delete cascade;
alter table assistant_tokens add constraint assistant_tokens_one_owner check ((access_key_id is null) <> (connection_id is null));
create index on assistant_tokens (connection_id) where connection_id is not null;
alter table oauth_codes alter column access_key_id drop not null;
alter table oauth_codes add column connection_id uuid references assistant_connections(id) on delete cascade;
alter table oauth_codes add constraint oauth_codes_one_owner check ((access_key_id is null) <> (connection_id is null));
create index on oauth_codes (connection_id) where connection_id is not null;

-- A person's approval for several Workspaces, in one transaction: the connection, one key per Workspace, the
-- registration marked as used and the one-time code. The core has checked the scopes and end date per Workspace; this
-- checks again what it can (the person is a member of each, none is the demo, at most ten, the default is among them)
-- and the trial trigger still has the last word per key. p_rows: [{workspace_id, prefix, secret_hash, scopes}].
-- Answers {connection_id, keys: [{workspace_id, id}]}.
create or replace function make_assistant_connection_for_workspaces(
  p_person text, p_client text, p_name text, p_expires_on date, p_default uuid, p_rows jsonb,
  p_code_hash text, p_redirect_uri text, p_code_challenge text, p_resource text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  conn uuid; r jsonb; key_id bigint; made jsonb := '[]'::jsonb; ws uuid;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 10 then raise exception 'one to ten Workspaces'; end if;
  if not exists (select 1 from jsonb_array_elements(p_rows) e where (e ->> 'workspace_id')::uuid = p_default) then raise exception 'the default must be one of them'; end if;
  insert into assistant_connections (person_id, oauth_client_id, default_workspace_id, expires_on)
    values (p_person, p_client, p_default, p_expires_on) returning id into conn;
  for r in select * from jsonb_array_elements(p_rows) loop
    ws := (r ->> 'workspace_id')::uuid;
    if ws = 'd3e00000-0000-4000-8000-000000000001'::uuid then raise exception 'the demo has no assistants'; end if;
    if not exists (select 1 from memberships where workspace_id = ws and user_id = p_person) then raise exception 'not a member'; end if;
    insert into access_keys (workspace_id, created_by, name, prefix, secret_hash, scopes, expires_on, kind, oauth_client_id, connection_id)
      values (ws, p_person, p_name, r ->> 'prefix', r ->> 'secret_hash', array(select jsonb_array_elements_text(r -> 'scopes')), p_expires_on, 'assistant', p_client, conn)
      returning id into key_id;
    made := made || jsonb_build_object('workspace_id', ws, 'id', key_id);
  end loop;
  update oauth_clients set used_at = now() where id = p_client and used_at is null;
  insert into oauth_codes (code_hash, client_id, connection_id, redirect_uri, code_challenge, resource, expires_at)
    values (p_code_hash, p_client, conn, p_redirect_uri, p_code_challenge, p_resource, now() + interval '10 minutes');
  return jsonb_build_object('connection_id', conn, 'keys', made);
end $$;
revoke execute on function make_assistant_connection_for_workspaces(text, text, text, date, uuid, jsonb, text, text, text, text) from public, anon, authenticated;
grant execute on function make_assistant_connection_for_workspaces(text, text, text, date, uuid, jsonb, text, text, text, text) to service_role;

-- Wraps a connection made before this migration (a key with no connection_id) in a parent row, moving its tokens and
-- codes, so no data migration runs over existing rows. ONE function that locks the key's row: a token being issued for
-- it (store_assistant_tokens takes the same lock) waits for this and then stores under the connection, so no token ends
-- up pointing at neither. Refuses a key that is not the person's own live assistant key. Answers the connection's id
-- (the existing one when the key already has one).
create or replace function upgrade_assistant_connection(p_key bigint, p_person text) returns uuid
language plpgsql security definer set search_path = public as $$
declare k access_keys%rowtype; conn uuid;
begin
  select * into k from access_keys where id = p_key for update;
  if not found or k.kind <> 'assistant' or k.created_by <> p_person or k.feed_id is not null or k.revoked_at is not null then
    raise exception 'not found';
  end if;
  if k.connection_id is not null then return k.connection_id; end if;
  insert into assistant_connections (person_id, oauth_client_id, default_workspace_id, expires_on)
    values (p_person, k.oauth_client_id, k.workspace_id, k.expires_on) returning id into conn;
  update access_keys set connection_id = conn where id = k.id;
  update assistant_tokens set connection_id = conn, access_key_id = null where access_key_id = k.id;
  update oauth_codes set connection_id = conn, access_key_id = null where access_key_id = k.id;
  return conn;
end $$;
revoke execute on function upgrade_assistant_connection(bigint, text) from public, anon, authenticated;
grant execute on function upgrade_assistant_connection(bigint, text) to service_role;

-- Stores freshly made tokens ([{token_hash, kind, expires_at}]) for a key or a connection. For a key it takes the
-- key's row lock first and stores under the connection if the key has joined one meanwhile (see above).
create or replace function store_assistant_tokens(p_key bigint, p_connection uuid, p_rows jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare conn uuid := p_connection;
begin
  if p_key is not null then
    select connection_id into conn from access_keys where id = p_key for update;
    if conn is null then
      insert into assistant_tokens (token_hash, access_key_id, kind, expires_at)
        select e ->> 'token_hash', p_key, e ->> 'kind', (e ->> 'expires_at')::timestamptz from jsonb_array_elements(p_rows) e;
      return;
    end if;
  end if;
  insert into assistant_tokens (token_hash, connection_id, kind, expires_at)
    select e ->> 'token_hash', conn, e ->> 'kind', (e ->> 'expires_at')::timestamptz from jsonb_array_elements(p_rows) e;
end $$;
revoke execute on function store_assistant_tokens(bigint, uuid, jsonb) from public, anon, authenticated;
grant execute on function store_assistant_tokens(bigint, uuid, jsonb) to service_role;

-- Adds a Workspace to a connection: a new key under it. Locks the connection row, so two additions at once cannot pass
-- the limit of ten together. Answers the key's id.
create or replace function add_key_to_connection(
  p_connection uuid, p_person text, p_workspace uuid, p_name text, p_prefix text, p_secret_hash text, p_scopes text[])
returns bigint language plpgsql security definer set search_path = public as $$
declare c assistant_connections%rowtype; key_id bigint;
begin
  select * into c from assistant_connections where id = p_connection for update;
  if not found or c.person_id <> p_person or c.revoked_at is not null then raise exception 'not found'; end if;
  if p_workspace = 'd3e00000-0000-4000-8000-000000000001'::uuid then raise exception 'the demo has no assistants'; end if;
  if not exists (select 1 from memberships where workspace_id = p_workspace and user_id = p_person) then raise exception 'not a member'; end if;
  if exists (select 1 from access_keys where connection_id = c.id and workspace_id = p_workspace and revoked_at is null) then raise exception 'already in'; end if;
  if (select count(*) from access_keys where connection_id = c.id and revoked_at is null) >= 10 then raise exception 'at most ten'; end if;
  insert into access_keys (workspace_id, created_by, name, prefix, secret_hash, scopes, expires_on, kind, oauth_client_id, connection_id)
    select p_workspace, p_person, p_name, p_prefix, p_secret_hash, p_scopes, c.expires_on, 'assistant', c.oauth_client_id, c.id
    returning id into key_id;
  return key_id;
end $$;
revoke execute on function add_key_to_connection(uuid, text, uuid, text, text, text, text[]) from public, anon, authenticated;
grant execute on function add_key_to_connection(uuid, text, uuid, text, text, text, text[]) to service_role;

-- Sets the default Workspace: it must be one where the connection still has a live key. Locks the connection row.
create or replace function set_connection_default(p_connection uuid, p_person text, p_workspace uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c assistant_connections%rowtype;
begin
  select * into c from assistant_connections where id = p_connection for update;
  if not found or c.person_id <> p_person or c.revoked_at is not null then raise exception 'not found'; end if;
  if not exists (select 1 from access_keys where connection_id = c.id and workspace_id = p_workspace and revoked_at is null) then raise exception 'not in the connection'; end if;
  update assistant_connections set default_workspace_id = p_workspace where id = c.id;
end $$;
revoke execute on function set_connection_default(uuid, text, uuid) from public, anon, authenticated;
grant execute on function set_connection_default(uuid, text, uuid) to service_role;

-- Ends a whole connection in one transaction: every key revoked, every token and code forgotten. Answers the keys it
-- ended ([{id, workspace_id, name}]) so the core can write one Audit Log line in each Workspace.
create or replace function end_assistant_connection(p_connection uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ended jsonb;
begin
  update assistant_connections set revoked_at = coalesce(revoked_at, now()), default_workspace_id = null where id = p_connection;
  with k as (update access_keys set revoked_at = now() where connection_id = p_connection and revoked_at is null returning id, workspace_id, name)
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'workspace_id', workspace_id, 'name', name)), '[]'::jsonb) into ended from k;
  delete from assistant_tokens where connection_id = p_connection;
  delete from oauth_codes where connection_id = p_connection;
  return ended;
end $$;
revoke execute on function end_assistant_connection(uuid) from public, anon, authenticated;
grant execute on function end_assistant_connection(uuid) to service_role;
