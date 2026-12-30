-- Rate limits, not caps, on new Workspaces (owner decision of 2026-12-30, spec 0134 section 9). A person makes as many
-- Workspaces as their subscription allows; a script (a program's key) is slowed down, and one assistant connection no
-- longer stops at ten Workspaces.

-- Which creations a program made: only these count against the program's hourly and daily limit. Deleting the Workspace
-- leaves the row (workspace_id empties), so making and deleting does not give the room back.
alter table assistant_workspace_creations add column by_program boolean not null default false;

-- The Workspace of a program's key: counts the person's program creations over all their keys and makes the Workspace in one
-- transaction, under the same lock per person as every other creation here, so calls at the same moment cannot both pass.
-- Answers 'hourly' or 'daily' with retry_after (seconds until there is room), else what assistant_workspace_make answers.
create function program_workspace_make(p_person text, p_name text, p_org uuid, p_trial_days int, p_trial_max int, p_allowance int,
  p_per_hour int, p_per_day int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  hour_oldest timestamptz;
  day_oldest timestamptz;
  r jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || p_person));
  -- The N-th newest creation within the window: there is one exactly when the window is full, and room comes when it leaves.
  select created_at into hour_oldest from assistant_workspace_creations
    where person_id = p_person and by_program and created_at > now() - interval '1 hour' order by created_at desc offset greatest(p_per_hour, 1) - 1 limit 1;
  select created_at into day_oldest from assistant_workspace_creations
    where person_id = p_person and by_program and created_at > now() - interval '24 hours' order by created_at desc offset greatest(p_per_day, 1) - 1 limit 1;
  if day_oldest is not null then
    return jsonb_build_object('answer', 'daily', 'retry_after', greatest(1, ceil(extract(epoch from day_oldest + interval '24 hours' - now()))::int));
  end if;
  if hour_oldest is not null then
    return jsonb_build_object('answer', 'hourly', 'retry_after', greatest(1, ceil(extract(epoch from hour_oldest + interval '1 hour' - now()))::int));
  end if;
  r := assistant_workspace_make(p_person, p_name, p_org, p_trial_days, p_trial_max, p_allowance, null, null, null, null, null, null, null);
  if r ->> 'answer' = 'ok' then
    update assistant_workspace_creations set by_program = true where person_id = p_person and workspace_id = (r ->> 'workspace_id')::uuid;
  end if;
  return r;
end $$;
revoke all on function program_workspace_make(text, text, uuid, int, int, int, int, int) from public, anon, authenticated;
grant execute on function program_workspace_make(text, text, uuid, int, int, int, int, int) to service_role;

-- As 20271268000000, without the ten Workspaces of a connection.
create or replace function assistant_workspace_make(p_person text, p_name text, p_org uuid, p_trial_days int, p_trial_max int, p_allowance int,
  p_daily int, p_monthly int, p_connection uuid, p_key_name text, p_prefix text, p_secret_hash text, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  made text;
  key_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || p_person));
  if p_connection is not null then
    perform 1 from assistant_connections where id = p_connection and person_id = p_person and revoked_at is null for update;
    if not found then raise exception 'not found'; end if;
  end if;
  if p_trial_days is not null then
    made := create_trial_workspace(p_person, p_name, p_trial_days, p_trial_max, p_org, p_allowance);
    if made not like 'ok:%' then return jsonb_build_object('answer', made); end if;
    ws := substr(made, 4)::uuid;
  else
    insert into workspaces (name, organisation_id) values (p_name, p_org) returning id into ws;
    insert into memberships (workspace_id, user_id, role) values (ws, p_person, 'owner');
  end if;
  if p_connection is not null then
    key_id := add_key_to_connection(p_connection, p_person, ws, p_key_name, p_prefix, p_secret_hash, p_scopes);
  end if;
  insert into assistant_workspace_creations (person_id, workspace_id) values (p_person, ws);
  return jsonb_build_object('answer', 'ok', 'workspace_id', ws, 'key_id', key_id);
end $$;

-- As 20270504100000, without the ten: a connection grows with every Workspace its assistant creates, and the person may
-- still add others by hand. The consent screen keeps its own limit on how many are ticked at once.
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
  insert into access_keys (workspace_id, created_by, name, prefix, secret_hash, scopes, expires_on, kind, oauth_client_id, connection_id)
    select p_workspace, p_person, p_name, p_prefix, p_secret_hash, p_scopes, c.expires_on, 'assistant', c.oauth_client_id, c.id
    returning id into key_id;
  return key_id;
end $$;
