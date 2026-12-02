-- The Mailbox poller (spec 0083, ticket 2; GLOSSARY: Mailbox, Held Reply).
-- mailbox_health: one row, how the last runs went, for Installation Health and for telling the Installation Admins once
-- when three runs in a row fail and once when it recovers. It keeps a reason in plain words, never a password, address or
-- message text.
create table mailbox_health (
  id smallint primary key check (id = 1),
  ok_at timestamptz,
  failed_at timestamptz,
  failure text check (char_length(failure) <= 300),
  failures_in_row int not null default 0,
  admins_told boolean not null default false
);
alter table mailbox_health enable row level security;
-- mailbox_held: a held reply that stays in the mailbox, flagged, until the person confirms it or 14 days pass. It keeps the
-- Message-ID and where the person was told, never the message.
create table mailbox_held (
  message_id text primary key check (char_length(message_id) <= 300),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  recipient_id text not null references profiles(id) on delete cascade,
  held_at timestamptz not null default now()
);
alter table mailbox_held enable row level security;
select attach_demo_guard('mailbox_held');
