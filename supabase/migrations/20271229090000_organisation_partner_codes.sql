-- Partner Code (GLOSSARY: Partner Code, Organisation; spec: partner kits, ticket T9): the code of the link a new Organisation
-- signed up through. A table of its own so it is stored once: one row per Organisation, never updated, gone with the Organisation.
-- Service role only. Additive.
create table organisation_partner_codes (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  partner_code text not null check (partner_code ~ '^[A-Z0-9][A-Z0-9-]{2,38}[A-Z0-9]$'),
  noted_at timestamptz not null default now()
);
alter table organisation_partner_codes enable row level security;
revoke all on table organisation_partner_codes from public, anon, authenticated;

create function organisation_partner_code_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  raise exception 'A Partner Code is stored once and never changed';
end $$;
revoke execute on function organisation_partner_code_fixed() from public, anon, authenticated;
create trigger organisation_partner_code_fixed before update on organisation_partner_codes
  for each row execute function organisation_partner_code_fixed();
