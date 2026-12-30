-- No cap on how many Workspaces an assistant or a program creates (owner decision of 2026-12-30, spec 0134 section 9).
-- As 20271218100000, without the day's and the 30 days' count. p_daily and p_monthly stay in the signature, unused, so that
-- assistant_first_workspace_make and the grants stay as they are. The rows are still written: a Workspace named there takes
-- fewer invitations in its first day. Trial rules, the Workspace Allowance and ten Workspaces per connection still apply.
create or replace function assistant_workspace_make(p_person text, p_name text, p_org uuid, p_trial_days int, p_trial_max int, p_allowance int,
  p_daily int, p_monthly int, p_connection uuid, p_key_name text, p_prefix text, p_secret_hash text, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  made text;
  key_id bigint;
begin
  -- One at a time for a person, so two cannot both pass the count of the connection's Workspaces.
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || p_person));
  if p_connection is not null then
    perform 1 from assistant_connections where id = p_connection and person_id = p_person and revoked_at is null for update;
    if not found then raise exception 'not found'; end if;
    if (select count(*) from access_keys where connection_id = p_connection and revoked_at is null) >= 10 then
      return jsonb_build_object('answer', 'ten');
    end if;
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
