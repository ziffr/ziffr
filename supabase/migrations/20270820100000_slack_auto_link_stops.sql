-- A person who disconnected their own Slack account (Connectors, "Disconnect my Slack account") is not found on Slack
-- by their email address again until they link an account themselves with a code. One row per Workspace and person;
-- written, read and removed by the core (service role) only.
create table slack_auto_link_stops (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  stopped_at timestamptz not null default now(),
  primary key (workspace_id, person_id)
);
alter table slack_auto_link_stops enable row level security;
revoke all on table slack_auto_link_stops from public, anon, authenticated;

-- A person's stop and the links they have are changed under one lock per Workspace and person, so a match by address that
-- runs at the same moment as a disconnect either is refused by the stop or is deleted by the disconnect, never survives it.
create or replace function slack_stop_lock(p_workspace uuid, p_person text) returns void
language sql as $$ select pg_advisory_xact_lock(hashtextextended('slack_stop:' || p_workspace::text || ':' || p_person, 0)) $$;

-- No match by email address (matched_by = 'email') is written for a person who stopped it. SQLSTATE ZF001 tells the core.
create or replace function slack_links_refuse_stopped() returns trigger language plpgsql as $$
begin
  if new.matched_by = 'email' then
    perform slack_stop_lock(new.workspace_id, new.person_id);
    if exists (select 1 from slack_auto_link_stops where workspace_id = new.workspace_id and person_id = new.person_id) then
      raise exception 'slack match by address stopped' using errcode = 'ZF001';
    end if;
  end if;
  return new;
end $$;
create trigger slack_links_refuse_stopped before insert or update on slack_links
  for each row execute function slack_links_refuse_stopped();

create or replace function slack_account_links_refuse_stopped() returns trigger language plpgsql as $$
declare w record;
begin
  if new.matched_by = 'email' then
    for w in select id from workspaces where organisation_id = new.organisation_id order by id loop
      perform slack_stop_lock(w.id, new.person_id);
    end loop;
    if exists (select 1 from slack_auto_link_stops s join workspaces x on x.id = s.workspace_id
               where x.organisation_id = new.organisation_id and s.person_id = new.person_id) then
      raise exception 'slack match by address stopped' using errcode = 'ZF001';
    end if;
  end if;
  return new;
end $$;
create trigger slack_account_links_refuse_stopped before insert or update on slack_account_links
  for each row execute function slack_account_links_refuse_stopped();

-- The person disconnects their own Slack account, in one transaction: the stop first, then their links in every Workspace
-- of the Organisation (for a hosted one: those they belong to or are linked in; otherwise the one Workspace), their
-- Organisation link, waiting codes, open Chat Proposals and Ask Ziffr turns from Slack. Returns how many links ended.
create or replace function disconnect_my_slack(p_workspace uuid, p_person text) returns integer
language plpgsql as $$
declare
  v_org uuid; v_implicit boolean; v_ids uuid[]; v_ended integer := 0; v_n integer; w uuid; l record;
begin
  select o.id, o.implicit into v_org, v_implicit from workspaces x join organisations o on o.id = x.organisation_id where x.id = p_workspace;
  select coalesce(array_agg(distinct id), '{}') into v_ids from (
    select p_workspace as id
    union
    select x.id from workspaces x
      where v_org is not null and not coalesce(v_implicit, true) and x.organisation_id = v_org
        and (exists (select 1 from memberships m where m.workspace_id = x.id and m.user_id = p_person)
             or exists (select 1 from slack_links k where k.workspace_id = x.id and k.person_id = p_person))
  ) s;
  -- Locks in one order, then the stop is written before anything is deleted.
  for w in select unnest(v_ids) as id order by 1 loop perform slack_stop_lock(w, p_person); end loop;
  insert into slack_auto_link_stops (workspace_id, person_id) select unnest(v_ids), p_person on conflict do nothing;
  delete from slack_links where workspace_id = any (v_ids) and person_id = p_person;
  get diagnostics v_n = row_count; v_ended := v_n;
  if v_org is not null then
    for l in delete from slack_account_links where organisation_id = v_org and person_id = p_person returning team_id loop
      v_ended := v_ended + 1;
      delete from chat_current_workspaces where person_id = p_person and app = 'slack' and team_key = l.team_id;
    end loop;
  end if;
  delete from slack_link_codes where workspace_id = any (v_ids) and person_id = p_person;
  update chat_proposals set state = 'expired', decided_at = now()
    where workspace_id = any (v_ids) and person_id = p_person and app = 'slack' and state in ('preparing', 'open');
  delete from ask_dialog_turns where workspace_id = any (v_ids) and person_id = p_person and app = 'slack';
  return v_ended;
end $$;
revoke all on function disconnect_my_slack(uuid, text) from public, anon, authenticated;
revoke all on function slack_stop_lock(uuid, text) from public, anon, authenticated;

-- Erasing a person (spec 0104): the row only says they stopped a match, so it goes with them.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('slack_auto_link_stops', 'person_id', 'erased', 'row');

select attach_demo_guard('slack_auto_link_stops');
create trigger practice_refuses before insert or update on slack_auto_link_stops for each row execute function practice_refuses();
insert into demo_closed_tables (table_name, reason) values
  ('slack_auto_link_stops', 'The demo has no Slack account to disconnect, and nobody there is matched by address.')
on conflict (table_name) do nothing;
