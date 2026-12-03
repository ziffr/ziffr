-- The Recipient reader (spec 0081, ticket #1711; GLOSSARY: Recipient, Release): a Recipient is invited by email address, signs
-- in with a link sent to it that only the browser which asked for it can use, reads only the Releases of the lists it was
-- invited to, and may press a button to confirm one. Service role only: row level security stays on with no policies and
-- nothing is granted to anon or authenticated; who may do what is decided in the core (ee/release-lists). A Recipient is
-- nobody's profile: these tables hold no person of the Workspace, only the address (as the hash of its mailbox, already in
-- release_list_recipients) and what the sign-in needs. Nothing here is free text, so nothing new is sealed.

-- What a Recipient's row now says. `activated_at` is when its address first signed in (a view can freeze only if there was
-- one); `revoked_at` is the cutoff of the frozen view; `hidden_at` is when the Owner chose to hide everything.
alter table release_list_recipients
  add column invited_by text references profiles(id) on delete set null,
  add column activated_at timestamptz,
  add column revoked_at timestamptz,
  add column revoked_by text references profiles(id) on delete set null,
  add column hidden_at timestamptz,
  add constraint release_list_recipients_revoked_has_time check (status <> 'revoked' or revoked_at is not null);
-- One live invitation per address and list; a revoked one may be followed by a new invitation.
create unique index release_list_recipients_one_live on release_list_recipients (list_id, address_hash) where status in ('pending', 'active');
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
  ('release_list_recipients', 'revoked_by', 'erased', 'value');

-- The demo never has a Recipient's sign-in, session or confirmation.
insert into demo_closed_tables (table_name, reason) values
  ('recipient_sign_ins', 'A Recipient signs in from an email link of a real Owner; the demo has none (spec 0081).'),
  ('recipient_sessions', 'A Recipient signs in from an email link of a real Owner; the demo has none (spec 0081).'),
  ('release_confirmations', 'A Recipient confirms a Release of a real Owner; the demo has none (spec 0081).')
on conflict (table_name) do nothing;
