-- The Mailbox poller keeps its place (spec 0083, ticket 2; GLOSSARY: Mailbox, Held Reply), so it never rescans the mailbox and
-- messages that are left alone cannot fill a window. Row security is on, with no policies: the service role only. Nothing
-- here holds a password, an address or a message's words.
-- mailbox_state: one row. The last UID handled and the UIDVALIDITY it belongs to (a new UIDVALIDITY means the numbers
-- start over, so the poller starts again from the top without touching anything), a fingerprint of the mailbox's address,
-- host and user (a different mailbox starts from the beginning), and a lease so two runs cannot overlap.
create table mailbox_state (
  id smallint primary key check (id = 1),
  uidvalidity bigint,
  last_uid bigint not null default 0 check (last_uid >= 0),
  fingerprint text check (char_length(fingerprint) <= 64),
  lease_until timestamptz
);
alter table mailbox_state enable row level security;

-- mailbox_pending: a message to look at again by its place, not by a rescan: 'retry' where the outcome could not be saved,
-- 'limited' where the sender was over the hourly limit (kept for up to 24 hours, then deleted without an answer).
create table mailbox_pending (
  uidvalidity bigint not null,
  uid bigint not null,
  kind text not null check (kind in ('retry', 'limited')),
  first_at timestamptz not null default now(),
  primary key (uidvalidity, uid)
);
create index mailbox_pending_first_idx on mailbox_pending (first_at);
alter table mailbox_pending enable row level security;

-- mailbox_held: a held reply is found again by its own id (id, reply_id, uid and uidvalidity), never by a Message-ID taken
-- from mail, and a duplicate is told by dedupe_key, a hash of the sender, the token and the Message-ID together, so a stranger
-- cannot use up another sender's key. The Message-ID stays only to check the message at that place is still the same one.
alter table mailbox_held drop constraint mailbox_held_pkey;
alter table mailbox_held add column id bigint generated always as identity primary key;
alter table mailbox_held add column uid bigint;
alter table mailbox_held add column uidvalidity bigint;
-- held_replies.id of the reply that waits for its person: gone when it was confirmed (or expired).
alter table mailbox_held add column reply_id bigint;
alter table mailbox_held add column dedupe_key text check (dedupe_key ~ '^[0-9a-f]{64}$');
create unique index mailbox_held_dedupe_idx on mailbox_held (dedupe_key) where dedupe_key is not null;
create index mailbox_held_held_at_idx on mailbox_held (held_at);

-- mailbox_seen: the replies already taken, by a hash of sender, token and Message-ID, so a second copy is deleted before it
-- counts against anybody's hourly limit. Forgotten after 30 days (a reply is taken for 30 days).
create table mailbox_seen (
  dedupe_key text primary key check (dedupe_key ~ '^[0-9a-f]{64}$'),
  seen_at timestamptz not null default now()
);
alter table mailbox_seen enable row level security;
