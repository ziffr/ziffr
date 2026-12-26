-- Partner Leads (GLOSSARY: Partner Lead, Organisation; spec: partner kits, ticket T12): what Ziffr Cloud tells a partner's
-- Organisation about those that signed up through its Partner Code. A date and whether they pay, nothing else: no id, no name,
-- nothing that points back to the other Organisation. One row per partner, replaced as a whole. Service role only. Additive.
create table organisation_partner_leads (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  leads jsonb not null check (jsonb_typeof(leads) = 'array' and jsonb_array_length(leads) <= 1000),
  updated_at timestamptz not null default now()
);
alter table organisation_partner_leads enable row level security;
revoke all on table organisation_partner_leads from public, anon, authenticated;
