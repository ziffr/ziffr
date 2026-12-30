-- An assistant connected by a person who has no Workspace yet (spec 0134, section 3, ticket #3605; GLOSSARY: Assistant
-- Connection). Such a connection has no Access Key: it can only prepare and, after the person's yes, make their first Workspace.

-- The one-time permission, given on the consent screen and cleared in the transaction that makes the Workspace; and the one
-- open proposal for it. Arguments are sealed with the Installation's key (there is no Workspace Key yet). The counter is the
-- day's limit of proposals.
alter table assistant_connections
  add column may_make_first_workspace boolean not null default false,
  add column first_code_hash text,
  add column first_args text,
  add column first_fingerprint text,
  add column first_proposed_at timestamptz,
  add column first_attempts integer not null default 0,
  add column first_attempts_since timestamptz;

-- The connection without a key, and the code for the assistant, in one transaction. Refuses a person who is a member of any Workspace.
create function make_first_assistant_connection(p_person text, p_client text, p_expires_on date, p_new_scopes text[],
  p_code_hash text, p_redirect_uri text, p_code_challenge text, p_resource text) returns uuid
language plpgsql security definer set search_path = public as $$
declare conn uuid;
begin
  -- Held until commit, as by the membership trigger below: a membership that arrives meanwhile cannot slip between check and insert.
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || p_person));
  if exists (select 1 from memberships where user_id = p_person) then raise exception 'already has a Workspace'; end if;
  if exists (select 1 from profiles where id = p_person and made_up_in is not null) then raise exception 'A made-up person cannot connect an assistant.'; end if;
  insert into assistant_connections (person_id, oauth_client_id, expires_on, may_make_first_workspace, new_workspace_scopes)
    values (p_person, p_client, p_expires_on, true, p_new_scopes) returning id into conn;
  update oauth_clients set used_at = now() where id = p_client and used_at is null;
  insert into oauth_codes (code_hash, client_id, connection_id, redirect_uri, code_challenge, resource, expires_at)
    values (p_code_hash, p_client, conn, p_redirect_uri, p_code_challenge, p_resource, now() + interval '10 minutes');
  return conn;
end $$;

-- Takes one of the person's proposals of the day, counted over all their connections (spec 0134: a limit per person); false when there are none left or the connection may not make a first Workspace.
create function assistant_first_attempt(p_connection uuid, p_person text, p_daily integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare c assistant_connections%rowtype; used integer;
begin
  -- One count at a time for a person, so two connections cannot both take the last one.
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || p_person));
  select * into c from assistant_connections where id = p_connection and person_id = p_person for update;
  if not found or c.revoked_at is not null or not c.may_make_first_workspace then return false; end if;
  -- Removed connections count too: disconnecting and connecting again gives nothing back.
  select coalesce(sum(first_attempts), 0) into used from assistant_connections where person_id = p_person and first_attempts_since > now() - interval '24 hours';
  if used >= p_daily then return false; end if;
  if c.first_attempts_since is null or c.first_attempts_since <= now() - interval '24 hours' then
    update assistant_connections set first_attempts = 1, first_attempts_since = now() where id = c.id;
    return true;
  end if;
  update assistant_connections set first_attempts = first_attempts + 1 where id = c.id;
  return true;
end $$;

-- The first Workspace and the connection's key there, once: under the same lock as assistant_workspace_make, only while the
-- connection still may, still runs and the person still has no Workspace.
create function assistant_first_workspace_make(p_person text, p_name text, p_org uuid, p_trial_days int, p_trial_max int, p_allowance int,
  p_daily int, p_monthly int, p_connection uuid, p_key_name text, p_prefix text, p_secret_hash text, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || p_person));
  perform 1 from assistant_connections where id = p_connection and person_id = p_person and revoked_at is null
    and may_make_first_workspace and expires_on >= current_date for update;
  if not found then raise exception 'not found'; end if;
  if exists (select 1 from memberships where user_id = p_person) then return jsonb_build_object('answer', 'have_one'); end if;
  r := assistant_workspace_make(p_person, p_name, p_org, p_trial_days, p_trial_max, p_allowance, p_daily, p_monthly,
    p_connection, p_key_name, p_prefix, p_secret_hash, p_scopes);
  if r ->> 'answer' = 'ok' then
    update assistant_connections set may_make_first_workspace = false, default_workspace_id = (r ->> 'workspace_id')::uuid where id = p_connection;
  end if;
  return r;
end $$;

revoke all on function make_first_assistant_connection(text, text, date, text[], text, text, text, text) from public, anon, authenticated;
revoke all on function assistant_first_attempt(uuid, text, integer) from public, anon, authenticated;
revoke all on function assistant_first_workspace_make(text, text, uuid, int, int, int, int, int, uuid, text, text, text, text[]) from public, anon, authenticated;
grant execute on function make_first_assistant_connection(text, text, date, text[], text, text, text, text) to service_role;
grant execute on function assistant_first_attempt(uuid, text, integer) to service_role;
grant execute on function assistant_first_workspace_make(text, text, uuid, int, int, int, int, int, uuid, text, text, text, text[]) to service_role;

-- Becoming a member of any Workspace ends the permission at once, so it cannot come back to life after they leave again.
create function end_first_workspace_permission() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Waits for a connection being made for this person, so the update below sees it.
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || new.user_id));
  update assistant_connections set may_make_first_workspace = false, first_code_hash = null where person_id = new.user_id and may_make_first_workspace;
  return new;
end $$;
revoke all on function end_first_workspace_permission() from public, anon, authenticated;
create trigger memberships_end_first_workspace after insert on memberships for each row execute function end_first_workspace_permission();
