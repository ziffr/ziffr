-- A person whose only Workspace is their own Nordwind (practice) Workspace counts as having none for the connection before
-- the first Workspace (spec 0134, follow-up to ticket #3605). The three functions of 20271266000000 that counted any
-- membership are replaced; the practice workspace itself stays closed to assistants.
create function has_own_workspace(p_person text) returns boolean language sql volatile security definer set search_path = public as $$
  select exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id where m.user_id = p_person and w.practice_for is null)
$$;
revoke all on function has_own_workspace(text) from public, anon, authenticated;
grant execute on function has_own_workspace(text) to service_role;

create or replace function make_first_assistant_connection(p_person text, p_client text, p_expires_on date, p_new_scopes text[],
  p_code_hash text, p_redirect_uri text, p_code_challenge text, p_resource text) returns uuid
language plpgsql security definer set search_path = public as $$
declare conn uuid;
begin
  -- Held until commit, as by the membership trigger below: a membership that arrives meanwhile cannot slip between check and insert.
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || p_person));
  if has_own_workspace(p_person) then raise exception 'already has a Workspace'; end if;
  if exists (select 1 from profiles where id = p_person and made_up_in is not null) then raise exception 'A made-up person cannot connect an assistant.'; end if;
  insert into assistant_connections (person_id, oauth_client_id, expires_on, may_make_first_workspace, new_workspace_scopes)
    values (p_person, p_client, p_expires_on, true, p_new_scopes) returning id into conn;
  update oauth_clients set used_at = now() where id = p_client and used_at is null;
  insert into oauth_codes (code_hash, client_id, connection_id, redirect_uri, code_challenge, resource, expires_at)
    values (p_code_hash, p_client, conn, p_redirect_uri, p_code_challenge, p_resource, now() + interval '10 minutes');
  return conn;
end $$;

create or replace function assistant_first_workspace_make(p_person text, p_name text, p_org uuid, p_trial_days int, p_trial_max int, p_allowance int,
  p_daily int, p_monthly int, p_connection uuid, p_key_name text, p_prefix text, p_secret_hash text, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || p_person));
  perform 1 from assistant_connections where id = p_connection and person_id = p_person and revoked_at is null
    and may_make_first_workspace and expires_on >= current_date for update;
  if not found then raise exception 'not found'; end if;
  if has_own_workspace(p_person) then return jsonb_build_object('answer', 'have_one'); end if;
  r := assistant_workspace_make(p_person, p_name, p_org, p_trial_days, p_trial_max, p_allowance, p_daily, p_monthly,
    p_connection, p_key_name, p_prefix, p_secret_hash, p_scopes);
  if r ->> 'answer' = 'ok' then
    update assistant_connections set may_make_first_workspace = false, default_workspace_id = (r ->> 'workspace_id')::uuid where id = p_connection;
  end if;
  return r;
end $$;

create or replace function end_first_workspace_permission() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Their own practice workspace is made at sign-in, and again on request: it ends nothing.
  if exists (select 1 from workspaces where id = new.workspace_id and practice_for = new.user_id) then return new; end if;
  -- Waits for a connection being made for this person, so the update below sees it.
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || new.user_id));
  update assistant_connections set may_make_first_workspace = false, first_code_hash = null where person_id = new.user_id and may_make_first_workspace;
  return new;
end $$;
