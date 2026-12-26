-- One-time codes of the console sign-in (GLOSSARY: Console Sign-in): Ziffr vouches for a signed-in person to a management
-- console on the same server. Only the hash of a code is kept, with the console's address it was made for and the PKCE
-- challenge. A code lives a minute and is deleted when it is traded. Only the server reads or writes this table.
create table console_signin_codes (
  code_hash text primary key check (char_length(code_hash) = 64),
  person_id text not null references profiles(id) on delete cascade,
  challenge text not null check (challenge ~ '^[A-Za-z0-9_-]{43}$'),
  audience text not null check (char_length(audience) <= 500),
  expires_at timestamptz not null
);
create index console_signin_codes_person on console_signin_codes (person_id);
alter table console_signin_codes enable row level security;
revoke all on table console_signin_codes from public, anon, authenticated;
-- A code is nothing without its person: it goes with them.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('console_signin_codes', 'person_id', 'erased', 'row');
