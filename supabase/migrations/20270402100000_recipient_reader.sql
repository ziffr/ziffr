-- The Recipient reader (spec 0081, ticket #1711; GLOSSARY: Recipient, Release): a Recipient is invited by email address, signs
-- in with a link sent to it that only the browser which asked for it can use, reads only the Releases of the lists it was
-- invited to, and may press a button to confirm one. Service role only: row level security stays on with no policies and
-- nothing is granted to anon or authenticated; who may do what is decided in the core (ee/release-lists). A Recipient is
-- nobody's profile: these tables hold no person of the Workspace, only the address (as the hash of its mailbox, already in
-- release_list_recipients) and what the sign-in needs. Nothing here is free text, so nothing new is sealed.

-- What a Recipient's row now says. `activated_at` is when its address first signed in (a view can freeze only if there was
-- one); `revoked_at` is the cutoff of the frozen view; `hidden_at` is when the Owner chose to hide everything.
alter table release_list_recipients
  add column exact_hash text check (exact_hash is null or char_length(exact_hash) = 64),
  add column invited_by text references profiles(id) on delete set null,
  add column activated_at timestamptz,
  add column revoked_at timestamptz,
  add column revoked_by text references profiles(id) on delete set null,
  add column hidden_at timestamptz,
  add constraint release_list_recipients_revoked_has_time check (status <> 'revoked' or revoked_at is not null);
-- A Recipient is the exact address (lowercase, domain in its plain form, NO plus-tag stripping): `exact_hash` is its SHA-256 and
-- is what finds a Recipient's rows, so two mailboxes that differ only by a +tag are two Recipients and a link goes only to the
-- address typed. `address_hash` stays the hash of the mailbox (mailboxKey), because erasing a person finds rows by it (spec 0071).
select set_config('ziffr.demo_seed', 'on', true);
update release_list_recipients set exact_hash = address_hash where exact_hash is null;
alter table release_list_recipients alter column exact_hash set not null;
create index release_list_recipients_exact on release_list_recipients (exact_hash);
-- One live invitation per address and list; a revoked one may be followed by a new invitation.
create unique index release_list_recipients_one_live on release_list_recipients (list_id, exact_hash) where status in ('pending', 'active');
create index release_list_recipients_invited_by on release_list_recipients (invited_by, created_at);

-- A sign-in link: only its SHA-256 is kept (`code_hash`), as is the SHA-256 of the one-time value (`nonce_hash`) that the
-- browser which asked for the link holds in a cookie; the link works only with that value, once, and before `expires_at`.
-- `recipient_id` is one row of the address: it ends the link when the address is erased.
create table recipient_sign_ins (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  recipient_id uuid not null references release_list_recipients(id) on delete cascade,
  code_hash text not null unique check (char_length(code_hash) = 64),
  nonce_hash text not null check (char_length(nonce_hash) = 64),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index recipient_sign_ins_recipient on recipient_sign_ins (recipient_id, created_at);

-- A Recipient's session: only the SHA-256 of the cookie's value is kept. What it may read is worked out from the address's
-- rows at every request, so revoking or erasing takes effect at once.
create table recipient_sessions (
  token_hash text primary key check (char_length(token_hash) = 64),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  recipient_id uuid not null references release_list_recipients(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index recipient_sessions_recipient on recipient_sessions (recipient_id);

-- A Recipient's confirmation of one Release: once per Release and Recipient (so pressing twice changes nothing), with when.
-- It goes with the Release or with the Recipient (erasing their data).
create table release_confirmations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  release_id uuid not null references releases(id) on delete cascade,
  recipient_id uuid not null references release_list_recipients(id) on delete cascade,
  confirmed_at timestamptz not null default now(),
  unique (release_id, recipient_id)
);
create index release_confirmations_recipient on release_confirmations (recipient_id);

alter table recipient_sign_ins enable row level security;
alter table recipient_sessions enable row level security;
alter table release_confirmations enable row level security;
revoke all on table recipient_sign_ins, recipient_sessions, release_confirmations from public, anon, authenticated;
select attach_demo_guard('recipient_sign_ins');
select attach_demo_guard('recipient_sessions');
select attach_demo_guard('release_confirmations');

-- Erasing a person (spec 0071): who invited and who revoked are emptied; the Recipient's own rows go with the address
-- (erase_person deletes release_list_recipients by address_hash, and these three go with their row).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('release_list_recipients', 'invited_by', 'erased', 'value'),
  ('release_list_recipients', 'revoked_by', 'erased', 'value'),
  ('recipient_sign_ins', 'recipient_id', 'erased', 'statement'),
  ('recipient_sessions', 'recipient_id', 'erased', 'statement'),
  ('release_confirmations', 'recipient_id', 'erased', 'statement');

-- The demo never has a Recipient's sign-in, session or confirmation.
insert into demo_closed_tables (table_name, reason) values
  ('recipient_sign_ins', 'A Recipient signs in from an email link of a real Owner; the demo has none (spec 0081).'),
  ('recipient_sessions', 'A Recipient signs in from an email link of a real Owner; the demo has none (spec 0081).'),
  ('release_confirmations', 'A Recipient confirms a Release of a real Owner; the demo has none (spec 0081).')
on conflict (table_name) do nothing;

-- The ledger of invitation emails to Recipients, one row per mail claimed. Append-only as far as the Owner goes: erasing a
-- Recipient's data deletes the Recipient's rows but never these, so "invite, erase, repeat" cannot mail strangers without end.
-- It holds no readable address, only the hash of the mailbox. Rows older than two days are dropped by the claim itself: only
-- the last 24 hours are ever counted.
create table recipient_invitation_emails (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  sent_by text references profiles(id) on delete set null,
  mailbox_hash text not null check (char_length(mailbox_hash) = 64),
  sent_at timestamptz not null default now()
);
create index on recipient_invitation_emails (sent_by, sent_at);
create index on recipient_invitation_emails (workspace_id, sent_at);
create index on recipient_invitation_emails (mailbox_hash, sent_at);
alter table recipient_invitation_emails enable row level security;
revoke all on table recipient_invitation_emails from public, anon, authenticated;
select attach_demo_guard('recipient_invitation_emails');
insert into demo_closed_tables (table_name, reason) values
  ('recipient_invitation_emails', 'Recipients are invited by a real Owner; the demo has none (spec 0081).')
on conflict (table_name) do nothing;
-- Kept after an erasure on purpose (it is the limit), as invitation_emails.sent_by is; the hash is dropped after two days.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('recipient_invitation_emails', 'sent_by', 'kept', null),
  ('recipient_invitation_emails', 'mailbox_hash', 'kept', null);

-- Invites one address in one transaction under locks on the Owner, the address and the Workspace (the same Workspace lock as
-- the invitations of people), so invitations sent at once cannot pass the cap or a limit. Answers 'duplicate' (already on the
-- list), 'cap' (more distinct Recipients than the plan allows), 'hourly' (the Owner's hourly limit: nothing is made), 'held'
-- (the Recipient is made but no email may go: the address asked not to be invited again, a daily limit is reached, or no stop
-- link can be signed; all answered alike) and 'ok' (made, and one email is claimed in the ledger).
create or replace function claim_recipient_invitation(p_row jsonb, p_owner text, p_mailbox_hash text, p_stop_key text, p_may_mail boolean, p_cap int, p_per_hour int, p_per_workspace int, p_per_address int)
returns text language plpgsql security definer set search_path = public as $$
declare r release_list_recipients;
begin
  if p_owner is null or p_mailbox_hash is null or p_stop_key is null then return 'hourly'; end if;
  r := jsonb_populate_record(null::release_list_recipients, p_row);
  perform pg_advisory_xact_lock(hashtext('recipient-owner:' || p_owner));
  perform pg_advisory_xact_lock(hashtext('invitation-address:' || p_stop_key));
  perform pg_advisory_xact_lock(hashtext('invitation-workspace:' || r.workspace_id::text));
  delete from recipient_invitation_emails where sent_at < now() - interval '2 days';
  if exists (select 1 from release_list_recipients where list_id = r.list_id and exact_hash = r.exact_hash and status in ('pending', 'active')) then return 'duplicate'; end if;
  if (select count(*) from recipient_invitation_emails where sent_by = p_owner and sent_at > now() - interval '1 hour') >= p_per_hour then return 'hourly'; end if;
  if p_cap is not null
     and not exists (select 1 from release_list_recipients x join release_lists l on l.id = x.list_id where l.owner_id = p_owner and x.exact_hash = r.exact_hash and x.status in ('pending', 'active'))
     and (select count(distinct x.exact_hash) from release_list_recipients x join release_lists l on l.id = x.list_id where l.owner_id = p_owner and x.status in ('pending', 'active')) >= p_cap then
    return 'cap';
  end if;
  insert into release_list_recipients (id, workspace_id, list_id, email, address_hash, exact_hash, status, invited_by)
    values (r.id, r.workspace_id, r.list_id, r.email, r.address_hash, r.exact_hash, 'pending', r.invited_by);
  if not p_may_mail
     or exists (select 1 from invitation_stops where address_key = p_stop_key)
     or (select count(*) from recipient_invitation_emails where workspace_id = r.workspace_id and sent_at > now() - interval '24 hours')
        + (select count(*) from invitation_emails where workspace_id = r.workspace_id and sent_at > now() - interval '24 hours') >= p_per_workspace
     or (select count(*) from recipient_invitation_emails where mailbox_hash = p_mailbox_hash and sent_at > now() - interval '24 hours')
        + (select count(*) from invitation_emails where address_key = p_stop_key and sent_at > now() - interval '24 hours') >= p_per_address then
    return 'held';
  end if;
  insert into recipient_invitation_emails (workspace_id, sent_by, mailbox_hash) values (r.workspace_id, p_owner, p_mailbox_hash);
  return 'ok';
end $$;
revoke execute on function claim_recipient_invitation(jsonb, text, text, text, boolean, int, int, int, int) from public, anon, authenticated;
grant execute on function claim_recipient_invitation(jsonb, text, text, text, boolean, int, int, int, int) to service_role;
