-- Mail Blocks (ticket #2945, GLOSSARY: Mail Block): an address that bounced for good, or whose holder reported a mail as
-- spam, gets no more mail from Ziffr. Amazon SES says so through SNS (ses-feedback.ts). Only a hash of the address is
-- kept, so a block outlives the erasure of its person, like tip_stops. No Workspace is named: a block holds for all.
create table mail_blocks (
  address_hash text primary key check (address_hash ~ '^[0-9a-f]{64}$'),
  reason text not null check (reason in ('bounce', 'complaint')),
  created_at timestamptz not null default now()
);

-- The SNS messages already acted on, so that one sent again changes nothing (a block an Admin lifted stays lifted).
-- A message older than an hour is refused anyway, so rows live two hours.
create table mail_feedback_seen (
  message_id text primary key check (char_length(message_id) between 1 and 200),
  seen_at timestamptz not null default now()
);

alter table mail_blocks enable row level security;
alter table mail_feedback_seen enable row level security;
revoke all on table mail_blocks, mail_feedback_seen from public, anon, authenticated;

insert into person_references (table_name, column_name, treatment, erasing) values ('mail_blocks', 'address_hash', 'kept', null);
