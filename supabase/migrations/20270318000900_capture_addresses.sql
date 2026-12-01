-- Sending a value by email to an address of one's own (spec 0077, part 2, ticket #1554; GLOSSARY: Quick add,
-- Quick add address, Held Reply). Add-only. Written and read by the core only (service role,
-- packages/core/src/capture-address.ts, mail-capture.ts and held-replies.ts): Row Level Security is on with no policy,
-- and no browser role has a grant. A Workspace Export holds none of it, and there is nothing to seal with the Workspace
-- Key: the address's secret is kept as its hash only, a mail as hashes, and none of its words.

-- One address per person and Workspace. A replaced or removed address is a deleted row, so everything that hangs on it
-- goes with it. Goes with the Workspace, with the person row, and with the person's place in the Workspace (below).
create table capture_addresses (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  -- sha256 of the secret part of the address, hex. The address itself is shown once and kept nowhere.
  secret_hash text not null unique check (secret_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  unique (workspace_id, person_id)
);
create index capture_addresses_person on capture_addresses (person_id);

-- The mails an address has taken, so that one that arrives again records nothing a second time. A row goes with the
-- address, and with the next mail to it once it is older than a mail may be.
create table capture_mails (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  address_id bigint not null references capture_addresses(id) on delete cascade,
  -- sha256, hex: of the Message-ID, or of the date and words, each with whether the provider vouched for the sender.
  mark text not null check (mark ~ '^[0-9a-f]{64}$'),
  at timestamptz not null default now(),
  unique (address_id, mark)
);

alter table capture_addresses enable row level security;
alter table capture_mails enable row level security;
revoke all on table capture_addresses, capture_mails from public, anon, authenticated;
grant select, insert, delete on table capture_addresses, capture_mails to service_role;
-- The demo's guard refuses a visitor's write, as on every table that has a workspace_id.
select attach_demo_guard('public.capture_addresses');
select attach_demo_guard('public.capture_mails');
insert into demo_closed_tables (table_name, reason) values
  ('capture_addresses', 'Quick add is off in the demo (spec 0077).'),
  ('capture_mails', 'Quick add is off in the demo (spec 0077).')
on conflict (table_name) do nothing;

-- Erasing a person (spec 0071) deletes their address; its mails and held mails go with it.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('capture_addresses', 'person_id', 'erased', 'row');

-- Removed from the Workspace (neither a membership nor a Contact left there): the person's address there is deleted,
-- so that a new invitation brings none back.
create function end_capture_addresses() returns trigger language plpgsql security definer set search_path = public as $$
declare person text := coalesce(to_jsonb(old) ->> 'user_id', to_jsonb(old) ->> 'person_id');
begin
  delete from capture_addresses a where a.workspace_id = old.workspace_id and a.person_id = person
    and not exists (select 1 from memberships m where m.workspace_id = old.workspace_id and m.user_id = person)
    and not exists (select 1 from contacts t where t.workspace_id = old.workspace_id and t.person_id = person);
  return old;
end $$;
revoke all on function end_capture_addresses() from public, anon, authenticated;
create trigger memberships_end_capture_addresses after delete on memberships for each row execute function end_capture_addresses();
create trigger contacts_end_capture_addresses after delete on contacts for each row execute function end_capture_addresses();

-- A Held Reply may now wait for a value sent unasked: it hangs on an address instead of a Delivery, so replacing or
-- removing the address ends it.
alter table held_replies alter column delivery_id drop not null;
alter table held_replies add column capture_address_id bigint references capture_addresses(id) on delete cascade;
alter table held_replies drop constraint held_replies_kind_check;
alter table held_replies add constraint held_replies_kind_check check (kind in ('value', 'reply', 'capture'));
alter table held_replies add constraint held_replies_one_origin check (
  num_nonnulls(delivery_id, capture_address_id) = 1 and (kind = 'capture') = (capture_address_id is not null));
create index held_replies_capture_idx on held_replies (capture_address_id, expires_at) where capture_address_id is not null;
