-- Sign-in Codes (GLOSSARY: Sign-in Code): one per address, replaced by the next sign-in email. The address is kept as a
-- hash, the code as an HMAC under a server secret, and the sign-in service's token sealed (packages/core/src/sign-in-codes.ts).
create table sign_in_codes (
  address_key text primary key check (address_key ~ '^[0-9a-f]{64}$'),
  code_mac text not null check (code_mac ~ '^[0-9a-f]{64}$'),
  token_sealed text not null check (length(token_sealed) <= 1000),
  kind text not null check (kind in ('magiclink', 'signup', 'recovery')),
  expires_at timestamptz not null
);
create index sign_in_codes_expires_at on sign_in_codes (expires_at);
alter table sign_in_codes enable row level security;
revoke all on table sign_in_codes from public, anon, authenticated;

-- Erasing a person (spec 0071) deletes their row, found by their address (packages/core/src/erase-person.ts).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('sign_in_codes', 'address_key', 'erased', 'statement');
