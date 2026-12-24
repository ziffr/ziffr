-- Workspaces made by an assistant or a program (spec 0134, section 3, ticket #3604; GLOSSARY: Assistant Connection, Workspace).

-- What the connection's key gets in a Workspace it creates, ticked by the person beforehand. Empty means the ticks shown first.
alter table assistant_connections add column new_workspace_scopes text[];

-- A program's key may also hold the right to create Workspaces (POST /api/v1/workspaces); the other permissions for acting after a
-- yes stay an assistant connection's only.
alter table public.access_keys drop constraint access_keys_after_a_yes_assistant_only;
alter table public.access_keys add constraint access_keys_after_a_yes_assistant_only
  check (kind = 'assistant' or not (scopes && array['people:invite', 'shares:confirm', 'figures:send', 'addresses:new']));

-- One row per Workspace made this way: the day's and the month's limit are counted here, across all connections and API calls,
-- and a Workspace named here takes fewer invitations in its first day. Deleting the Workspace gives no place back.
create table assistant_workspace_creations (
  id bigint generated always as identity primary key,
  person_id text not null references profiles(id) on delete cascade,
  workspace_id uuid references workspaces(id) on delete set null,
  created_at timestamptz not null default now()
);
create index assistant_workspace_creations_person on assistant_workspace_creations (person_id, created_at);
create index assistant_workspace_creations_workspace on assistant_workspace_creations (workspace_id);
alter table assistant_workspace_creations enable row level security;
revoke all on table assistant_workspace_creations from public, anon, authenticated;
select attach_demo_guard('assistant_workspace_creations');
insert into demo_closed_tables (table_name, reason) values
  ('assistant_workspace_creations', 'The demo has no Access Keys, so nothing is made from it (spec 0134).')
on conflict (table_name) do nothing;
insert into person_references (table_name, column_name, treatment, erasing) values
  ('assistant_workspace_creations', 'person_id', 'erased', 'row');

-- Makes the Workspace and, for a connection, its key there, in one transaction: the limits are counted under a lock per person and
-- nothing is left half made. p_trial null makes an ordinary Workspace; p_connection null (a program's key) adds no key.
-- Answers 'ok' with workspace_id (and key_id), else 'daily', 'monthly', 'ten', 'allowance' or the trial's refusal.
create function assistant_workspace_make(p_person text, p_name text, p_org uuid, p_trial_days int, p_trial_max int, p_allowance int,
  p_daily int, p_monthly int, p_connection uuid, p_key_name text, p_prefix text, p_secret_hash text, p_scopes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  made text;
  key_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('assistant_workspace:' || p_person));
  if (select count(*) from assistant_workspace_creations where person_id = p_person and created_at > now() - interval '24 hours') >= p_daily then
    return jsonb_build_object('answer', 'daily');
  end if;
  if (select count(*) from assistant_workspace_creations where person_id = p_person and created_at > now() - interval '30 days') >= p_monthly then
    return jsonb_build_object('answer', 'monthly');
  end if;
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
revoke all on function assistant_workspace_make(text, text, uuid, int, int, int, int, int, uuid, text, text, text, text[]) from public, anon, authenticated;
grant execute on function assistant_workspace_make(text, text, uuid, int, int, int, int, int, uuid, text, text, text, text[]) to service_role;

-- As before, and: a Workspace an assistant made takes 3 invitations by spoken yes in its first 24 hours, whoever confirms them.
create or replace function assistant_limit_take(p_id uuid, p_uses jsonb, p_max jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_person text;
  v_workspace uuid;
  k text;
  n bigint;
begin
  select person_id, workspace_id into v_person, v_workspace from assistant_proposals where id = p_id and state = 'confirmed';
  if not found then return 'gone'; end if;
  perform pg_advisory_xact_lock(hashtext('assistant_proposal:' || v_person));
  if coalesce((p_uses ->> 'invitations')::bigint, 0) > 0
    and exists (select 1 from assistant_workspace_creations where workspace_id = v_workspace and created_at > now() - interval '24 hours') then
    perform pg_advisory_xact_lock(hashtext('assistant_new_workspace:' || v_workspace::text));
    select coalesce(sum((uses ->> 'invitations')::bigint), 0) into n from assistant_proposals
      where workspace_id = v_workspace and confirmed_at is not null and id <> p_id;
    if n + (p_uses ->> 'invitations')::bigint > 3 then return 'new_workspace_invitations'; end if;
  end if;
  for k in select jsonb_object_keys(p_uses) loop
    select coalesce(sum((uses ->> k)::bigint), 0) into n from assistant_proposals
      where person_id = v_person and confirmed_at > now() - interval '24 hours' and id <> p_id;
    if (p_uses ->> k)::bigint > 0 and n + (p_uses ->> k)::bigint > coalesce((p_max ->> k)::bigint, 0) then return k; end if;
  end loop;
  update assistant_proposals set uses = p_uses, confirmed_at = now() where id = p_id;
  return 'ok';
end $$;
