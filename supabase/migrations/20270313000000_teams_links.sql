-- Who people are in Microsoft Teams (spec 0076, ticket #1509; GLOSSARY: Connector, Contact). A member or Contact of a
-- connected Workspace is linked to one Teams account of its organisation, found by their address or by a code they
-- sent the bot. Server-only like every table: RLS without a policy, and no rights for a browser.

-- One person, one Teams account per Workspace, and one account is one person there. No name and no address is kept:
-- only Teams' ids, and for a match by address a mark of that address made with the Workspace Key, by which a changed
-- address ends the match.
create table teams_links (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  tenant_id text not null check (tenant_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  teams_user_id text not null check (char_length(teams_user_id) between 1 and 200),
  conversation_id text not null check (char_length(conversation_id) between 1 and 500),
  service_url text not null check (char_length(service_url) between 1 and 500),
  matched_by text not null check (matched_by in ('email', 'code')),
  address_mark text check (char_length(address_mark) between 1 and 200),
  linked_at timestamptz not null default now(),
  primary key (workspace_id, person_id),
  unique (workspace_id, teams_user_id),
  check (matched_by <> 'email' or address_mark is not null)
);
create index teams_links_conversation on teams_links (tenant_id, conversation_id);

-- What waits for one person in one Workspace, only as a hash: a code a member made on the Connectors page ('member'),
-- one made on a Contact's personal form ('form'), or, once a Contact's code arrived from Teams, the request they
-- confirm by email ('confirm'), which holds the account that sent it. A new one ends the last.
create table teams_link_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('member', 'form', 'confirm')),
  tenant_id text check (tenant_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  teams_user_id text check (char_length(teams_user_id) between 1 and 200),
  conversation_id text check (char_length(conversation_id) between 1 and 500),
  service_url text check (char_length(service_url) between 1 and 500),
  address_mark text check (address_mark ~ '^[0-9a-f]{32}$'),
  number_mark text check (number_mark ~ '^[0-9a-f]{32}$'),
  tries int not null default 0 check (tries >= 0),
  created_at timestamptz not null default now(),
  unique (workspace_id, person_id),
  check ((kind = 'confirm') = (tenant_id is not null and teams_user_id is not null and conversation_id is not null
    and service_url is not null and address_mark is not null and number_mark is not null))
);

alter table teams_links enable row level security;
revoke all on table teams_links from public, anon, authenticated;
alter table teams_link_codes enable row level security;
revoke all on table teams_link_codes from public, anon, authenticated;

-- The demo connects nothing (spec 0051).
select attach_demo_guard('public.teams_links');
select attach_demo_guard('public.teams_link_codes');
insert into demo_closed_tables (table_name, reason) values
  ('teams_links', 'The demo connects no Microsoft Teams account (spec 0076).'),
  ('teams_link_codes', 'The demo connects no Microsoft Teams account (spec 0076).')
  on conflict (table_name) do nothing;

-- A Practice Workspace connects nothing either (spec 0063).
create trigger practice_refuses before insert or update on teams_links for each row execute function practice_refuses();
create trigger practice_refuses before insert or update on teams_link_codes for each row execute function practice_refuses();

-- A Workspace that lets its organisation go, or connects another, forgets who people were there.
create function teams_links_unconnected() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.tenant_id = old.tenant_id then return null; end if;
  delete from teams_link_codes where workspace_id = old.workspace_id;
  delete from teams_links where workspace_id = old.workspace_id;
  return null;
end $$;
create trigger teams_links_unconnected after delete or update of tenant_id on teams_connections
  for each row execute function teams_links_unconnected();

-- Whoever is neither a member nor a Contact of a Workspace any more is nobody there in Teams.
create function teams_links_person_gone() returns trigger language plpgsql security definer set search_path = public as $$
declare ws uuid := old.workspace_id; who text;
begin
  who := to_jsonb(old) ->> tg_argv[0];
  if exists (select 1 from memberships m where m.workspace_id = ws and m.user_id = who)
    or exists (select 1 from contacts c where c.workspace_id = ws and c.person_id = who) then return null; end if;
  delete from teams_link_codes where workspace_id = ws and person_id = who;
  delete from teams_links where workspace_id = ws and person_id = who;
  return null;
end $$;
create trigger teams_links_member_gone after delete on memberships
  for each row execute function teams_links_person_gone('user_id');
create trigger teams_links_contact_gone after delete on contacts
  for each row execute function teams_links_person_gone('person_id');

revoke execute on function teams_links_unconnected(), teams_links_person_gone() from public, anon, authenticated;

-- A Contact's confirmation emails are counted like Telegram's (claim_test_message), under a way of their own.
alter table test_message_sends drop constraint test_message_sends_way_check;
alter table test_message_sends add constraint test_message_sends_way_check check (way in ('email', 'slack', 'telegram', 'teams'));
