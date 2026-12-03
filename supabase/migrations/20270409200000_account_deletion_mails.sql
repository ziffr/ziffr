-- Deleting your account, the emails (spec 0071 ticket 4; GLOSSARY: Deleted person). The request row remembers that the
-- reminder a day before was sent. The last email, after the erasing, goes to an address that no longer exists anywhere
-- else, so it is kept sealed (AES-256-GCM, bound to its row) in a table of its own that names no person: only the sealed
-- address and when it was made. The row is removed once the email is sent, and at the latest after seven days of failed
-- sending. `erased_at` stays empty until the person is erased, so nothing says "deleted" before it is true. Service role
-- only; no workspace_id, so the demo guard does not apply (the core refuses the demo).
alter table account_deletions add column reminder_sent_at timestamptz;

create table account_deletion_notices (
  id uuid primary key,
  sealed_address text not null check (char_length(sealed_address) between 20 and 1000),
  created_at timestamptz not null default now(),
  erased_at timestamptz
);
alter table account_deletion_notices enable row level security;
revoke all on table account_deletion_notices from public, anon, authenticated;

-- The person inventory (spec 0071): the sealed address names no person id and cannot be read without the key. It is
-- there only for the last email after erasing, removed once sent and after seven days at most, so erasing has nothing to do.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('account_deletion_notices', 'sealed_address', 'not_a_person', null);
