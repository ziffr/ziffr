-- Spreadsheet Links (spec 0092, ticket #2221): a secret address a spreadsheet fetches, giving the values of the Metrics
-- one person picked, as that person may see them at the moment of the read. Only the secret's SHA-256 is stored.
-- Written and read by the core only.
create table spreadsheet_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  person_id text not null references profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  metric_ids bigint[] not null check (cardinality(metric_ids) between 1 and 50),
  secret_hash text not null unique check (secret_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_read_at timestamptz,
  window_started_at timestamptz,
  window_reads integer not null default 0
);
create index spreadsheet_links_person on spreadsheet_links (workspace_id, person_id);
alter table spreadsheet_links enable row level security;
revoke all on table spreadsheet_links from public, anon, authenticated;
select attach_demo_guard('spreadsheet_links');
insert into person_references (table_name, column_name, treatment, erasing)
values ('spreadsheet_links', 'person_id', 'erased', 'row');
insert into demo_closed_tables (table_name, reason)
values ('spreadsheet_links', 'The demo hands out no address that gives values away.') on conflict (table_name) do nothing;

-- An Owner's switch; on unless switched off.
alter table workspaces add column spreadsheet_links_off boolean not null default false;

-- Switching off ends every address for good: switching on again revives none.
create function end_spreadsheet_links_of_workspace() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from spreadsheet_links where workspace_id = new.id;
  return new;
end;
$$;
revoke all on function end_spreadsheet_links_of_workspace() from public, anon, authenticated;
create trigger end_spreadsheet_links_off after update of spreadsheet_links_off on workspaces
  for each row when (new.spreadsheet_links_off) execute function end_spreadsheet_links_of_workspace();

-- Leaving a Workspace ends the person's addresses there: a new membership revives none.
create function end_spreadsheet_links_of_member() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from spreadsheet_links where workspace_id = old.workspace_id and person_id = old.user_id;
  return old;
end;
$$;
revoke all on function end_spreadsheet_links_of_member() from public, anon, authenticated;
create trigger end_spreadsheet_links after delete on memberships
  for each row execute function end_spreadsheet_links_of_member();

-- Makes one, with the switch, the membership and the limit checked under locks, so that none is made beside a switch or
-- a removal in flight and two requests cannot both take the last place. Answers the new id, or why not.
create function make_spreadsheet_link(p_workspace uuid, p_person text, p_name text, p_metrics bigint[], p_hash text, p_limit integer, p_unused_days integer)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  perform 1 from workspaces where id = p_workspace and not spreadsheet_links_off for no key update;
  if not found then return 'off'; end if;
  perform 1 from memberships where workspace_id = p_workspace and user_id = p_person for share;
  if not found then return 'not_member'; end if;
  delete from spreadsheet_links where workspace_id = p_workspace and person_id = p_person
    and coalesce(last_read_at, created_at) < now() - make_interval(days => p_unused_days);
  if (select count(*) from spreadsheet_links where workspace_id = p_workspace and person_id = p_person) >= p_limit then return 'full'; end if;
  insert into spreadsheet_links (workspace_id, person_id, name, metric_ids, secret_hash)
  values (p_workspace, p_person, p_name, p_metrics, p_hash) returning id into v_id;
  return v_id::text;
end;
$$;
revoke all on function make_spreadsheet_link(uuid, text, text, bigint[], text, integer, integer) from public, anon, authenticated;
grant execute on function make_spreadsheet_link(uuid, text, text, bigint[], text, integer, integer) to service_role;

-- Ends one that went unused too long, else counts the read in its hour, in one statement.
create function read_spreadsheet_link(p_hash text, p_limit integer, p_unused_days integer)
returns table(workspace_id uuid, person_id text, metric_ids bigint[], allowed boolean)
language plpgsql security definer set search_path = public as $$
begin
  delete from spreadsheet_links l where l.secret_hash = p_hash
    and coalesce(l.last_read_at, l.created_at) < now() - make_interval(days => p_unused_days);
  return query
  update spreadsheet_links l set
    window_reads = case when l.window_started_at > now() - interval '1 hour' then l.window_reads + 1 else 1 end,
    window_started_at = case when l.window_started_at > now() - interval '1 hour' then l.window_started_at else now() end,
    last_read_at = now()
  where l.secret_hash = p_hash
  returning l.workspace_id, l.person_id, l.metric_ids, l.window_reads <= p_limit;
end;
$$;
revoke all on function read_spreadsheet_link(text, integer, integer) from public, anon, authenticated;
grant execute on function read_spreadsheet_link(text, integer, integer) to service_role;

-- A Practice Workspace holds a Spreadsheet Link only for the person it was made for, as with Calendar Links. The
-- allowances are the ones before, with this one line added.
create or replace function practice_allows(p_table text, p_row jsonb) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      -- Links and Webhooks the person made themselves.
      when p_table = 'view_links' then p_row->>'created_by' = w.practice_for
      when p_table = 'calendar_links' then p_row->>'person_id' = w.practice_for
      when p_table = 'spreadsheet_links' then p_row->>'person_id' = w.practice_for
      when p_table = 'webhooks' then p_row->>'created_by' = w.practice_for and coalesce(p_row->>'owner_id', w.practice_for) = w.practice_for
      when p_table = 'webhook_sends' then exists (select 1 from webhooks h where h.id = (p_row->>'webhook_id')::uuid and h.workspace_id = w.id and h.created_by = w.practice_for)
      -- A message to the person themself, by a way they switched on. Never to anyone else, whatever the way.
      when p_table = 'deliveries' then p_row->>'recipient_id' = w.practice_for and practice_way_on(w.id, p_row->>'connector')
      -- A send is counted only for a Delivery to the person themself, going to the very destination recorded.
      when p_table = 'email_sends' then practice_send_is_ours(w.id, w.practice_for, p_row->>'delivery_id') and exists (
        select 1 from practice_ways y where y.workspace_id = w.id and y.way = 'email' and y.address_key = p_row->>'address_key')
      when p_table = 'slack_sends' then practice_send_is_ours(w.id, w.practice_for, p_row->>'delivery_id') and exists (
        select 1 from practice_ways y where y.workspace_id = w.id and y.way = 'slack' and y.destination = lower(p_row->>'recipient_key')
          and split_part(y.destination, ':', 1) = lower(p_row->>'team_id'))
      when p_table = 'telegram_sends' then practice_send_is_ours(w.id, w.practice_for, p_row->>'delivery_id') and exists (
        select 1 from practice_ways y where y.workspace_id = w.id and y.way = 'telegram' and y.destination = p_row->>'chat_id')
      when p_table in ('slack_installations', 'slack_install_states') then practice_way_on(w.id, 'slack')
      -- Only their own account, linked with their own code: never one found by an address.
      when p_table = 'slack_links' then practice_way_on(w.id, 'slack') and p_row->>'person_id' = w.practice_for and p_row->>'matched_by' = 'code'
      when p_table = 'slack_link_codes' then practice_way_on(w.id, 'slack') and p_row->>'person_id' = w.practice_for
      when p_table = 'telegram_workspaces' then practice_way_on(w.id, 'telegram')
      when p_table in ('telegram_links', 'telegram_link_codes') then practice_way_on(w.id, 'telegram') and p_row->>'person_id' = w.practice_for
      else false
    end
    from workspaces w
    where w.id = (p_row->>'workspace_id')::uuid and w.practice_for is not null
  ), false)
$$;
create trigger practice_refuses before insert or update on spreadsheet_links for each row execute function practice_refuses();
