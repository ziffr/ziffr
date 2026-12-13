-- Organisation Requests (spec 0114, ticket 2): what an Organisation Admin files for a Workspace's Owners and Admins to answer. One table
-- for the add kind and, later (ticket 4), the removal kind, so the inbox is shared. A request names only addresses, a role and
-- Workspaces, never content. The addresses are kept only while the request waits: a decision clears them (the Organisation Log keeps
-- counts). Written only by the core (organisation-requests.ts); nothing here is reachable from a browser.
create table organisation_requests (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  kind text not null check (kind in ('add', 'removal')),
  -- Person ids, not names and no foreign key (as organisation_log): erasing a person never needs this row.
  requested_by text not null,
  -- The add kind: the role asked for (never Owner) and the addresses; the removal kind (ticket 4) names a person instead.
  role text check (role in ('guest', 'member', 'admin')),
  emails text[] not null default '{}' check (cardinality(emails) <= 20),
  -- How many addresses were asked for: the Admin sees this number for ever, the addresses only while the request waits.
  address_count integer not null default 0,
  subject_person_id text,
  remove_now boolean not null default false,
  created_at timestamptz not null default now(),
  check (kind <> 'add' or role is not null)
);
create index on organisation_requests (organisation_id, id desc);
create index on organisation_requests (requested_by);
alter table organisation_requests enable row level security;
revoke all on table organisation_requests from public, anon, authenticated;

-- One row per Workspace the request is for, with its own state: waiting, approved, declined or withdrawn.
create table organisation_request_workspaces (
  id bigint generated always as identity primary key,
  request_id bigint not null references organisation_requests(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'declined', 'withdrawn')),
  decided_by text,
  decided_at timestamptz,
  -- Set once when the Owners and Admins were reminded after 14 days.
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (request_id, workspace_id)
);
create index on organisation_request_workspaces (workspace_id, state);
create index on organisation_request_workspaces (state, created_at) where state = 'waiting';
alter table organisation_request_workspaces enable row level security;
revoke all on table organisation_request_workspaces from public, anon, authenticated;

-- Erasing a person (spec 0104): the ids stay as opaque text.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_requests', 'requested_by', 'kept', null),
  ('organisation_requests', 'subject_person_id', 'kept', null),
  -- Addresses of people who may not be in Ziffr yet, held only while the request waits and dropped when it is answered or withdrawn.
  -- Erasing a person who has such an address takes it out of waiting requests too (erase_person, below).
  ('organisation_requests', 'emails', 'erased', 'statement'),
  ('organisation_request_workspaces', 'decided_by', 'kept', null);

insert into demo_closed_tables (table_name, reason) values
  ('organisation_requests', 'Organisation Requests belong to the Organisation, never to the demo.'),
  ('organisation_request_workspaces', 'Organisation Requests belong to the Organisation, never to the demo.')
on conflict (table_name) do nothing;

select attach_demo_guard('organisation_request_workspaces');

-- erase_person as it was (tips migration), with waiting Organisation Requests cleaned of the person's address.
create or replace function erase_person(p_person text, p_address text, p_mailbox text, p_sign_in_key text, p_server_admins text[], p_found jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare who profiles%rowtype; address text; is_admin boolean;
begin
  perform pg_advisory_xact_lock(hashtext('installation:claim'));
  select * into who from profiles where id = p_person for update;
  if not found then return jsonb_build_object('outcome', 'none'); end if;
  -- A Contact belongs to the Workspace that made them. Somebody who signed in on a Contact's row is a person of their own.
  if who.made_up_in is not null
     or (who.erased_at is null and who.auth_user_id is null and (who.contact_workspace is not null or who.role = 'Contact'))
     or exists (select 1 from feeds where person_id = p_person)
     or exists (select 1 from memberships where user_id = p_person and workspace_id = 'd3e00000-0000-4000-8000-000000000001') then
    return jsonb_build_object('outcome', 'not_a_person');
  end if;
  if exists (select 1 from memberships where user_id = p_person) then return jsonb_build_object('outcome', 'member'); end if;
  address := lower(who.email);
  if address is distinct from lower(p_address) then return jsonb_build_object('outcome', 'changed'); end if;
  is_admin := exists (select 1 from installation_admins where person_id = p_person)
    or (who.auth_user_id is not null and coalesce(address = any (p_server_admins), false));
  if is_admin
     and not exists (select 1 from installation_admins where person_id <> p_person)
     and not exists (select 1 from unnest(p_server_admins) a where a is distinct from address)
     and exists (select 1 from profiles where id <> p_person and auth_user_id is not null and made_up_in is null) then
    return jsonb_build_object('outcome', 'only_admin');
  end if;

  perform erase_person_from_versions(p_person, p_found -> 'names');
  if address is not null then
    update intake_log i set sender = x.sender from jsonb_to_recordset(coalesce(p_found -> 'intake', '[]')) x(id bigint, sender text)
      where i.id = x.id and i.sender_id is null;
    -- Also an Invitation sent to another spelling of the same mailbox.
    delete from invitations where lower(email) = address or address_key = p_mailbox;
    delete from share_proposals where lower(recipient_email) = address or recipient_key = p_mailbox;
    -- A no to Tips, or a stop of Ziffr's emails, outlives the account as a hash of the mailbox (spec 0091). Asked before
    -- the rows that say so are removed.
    insert into tip_stops (address_hash)
      select encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex')
      where p_mailbox is not null and (exists (select 1 from tip_choices where person_id = p_person and not wants)
        or exists (select 1 from email_opt_outs where person_id = p_person)
        or exists (select 1 from usage_digest_opt_outs where person_id = p_person)
        or exists (select 1 from invitation_stops where address_key = p_mailbox))
      on conflict do nothing;
    delete from invitation_stops where address_key = p_mailbox;
    delete from practice_ways where address_key = p_mailbox or lower(destination) = address;
    update email_sends set address_key = 'deleted-person' where address_key = p_mailbox;
    update invitation_emails set address_key = 'deleted-person' where address_key = p_mailbox;
    update trial_spent set address_hash = null where address_hash = encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex');
    delete from held_replies where address_hash = encode(sha256(convert_to(address, 'UTF8')), 'hex');
    delete from sign_in_requests where address_key = p_sign_in_key;
    -- A Release List's Recipient at this address (spec 0081); the address itself is sealed, the mailbox is not.
    delete from release_list_recipients where address_hash = encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex');
    -- A waiting Organisation Request (spec 0114) that holds this address: a request that asked for only this address goes (its
    -- Workspace rows with it); in others the address is dropped and the count lowered. Answered requests hold no addresses.
    delete from organisation_requests r where r.kind = 'add' and cardinality(r.emails) > 0
      and not exists (select 1 from unnest(r.emails) e where lower(e) <> address)
      and exists (select 1 from unnest(r.emails) e where lower(e) = address)
      and exists (select 1 from organisation_request_workspaces w where w.request_id = r.id and w.state = 'waiting');
    update organisation_requests r set
      emails = array(select e from unnest(r.emails) e where lower(e) <> address),
      address_count = greatest(address_count - (select count(*)::int from unnest(r.emails) e where lower(e) = address), 0)
      where exists (select 1 from unnest(r.emails) e where lower(e) = address);
  end if;
  perform erase_person_rows(p_person);
  update profiles set name = 'Deleted person', email = null, phone = null, slack_handle = null, role = '', color = '#8a8f98',
    appearance = 'system', is_owner = false, erased_at = coalesce(erased_at, now())
    where id = p_person;
  return jsonb_build_object('outcome', 'ok', 'auth_user_id', who.auth_user_id);
end $$;
