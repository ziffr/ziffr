-- An Organisation's Model Key for Ask Ziffr (spec 0119, "The key"; GLOSSARY: Model Key, Organisation, Organisation Admin). Adds only.
--   organisation_model_keys  one row per Organisation: the provider, the key SEALED under the Organisation with ZIFFR_SECRETS_KEY (the
--                            way Slack's and WhatsApp's tokens are held by an Organisation, spec 0112; the Workspace Key does not exist
--                            at this level), its last four characters, who set it and when, the last good test and the last error in our
--                            own words. Written and read only by the core with the service role: Row Level Security is on with no policy.
--   workspace_model_keys.copied_from_organisation_at  set when a Workspace copied the Organisation's key into its own row (re-sealed with
--                            the Workspace Key): the Organisation key's set_at at that moment, so the page can say "newer" later.
-- The key is never exported, never in the Audit Log and never in a Showcase.
create table organisation_model_keys (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  provider text not null check (provider in ('anthropic')),
  -- Sealed with ZIFFR_SECRETS_KEY, named by its Organisation.
  model_key text not null check (char_length(model_key) between 20 and 4000),
  last_four text not null check (char_length(last_four) = 4),
  set_by text references profiles(id) on delete set null,
  set_at timestamptz not null default now(),
  last_ok_at timestamptz,
  -- Our own words for what to do; never any text from the provider.
  last_error text check (char_length(last_error) <= 300)
);
alter table organisation_model_keys enable row level security;
revoke all on table organisation_model_keys from public, anon, authenticated;

alter table workspace_model_keys add column copied_from_organisation_at timestamptz;

insert into demo_closed_tables (table_name, reason) values
  ('organisation_model_keys', 'A real credential at a provider; the demo has none (spec 0119).')
on conflict (table_name) do nothing;

-- Erasing a person (spec 0071): the key's history stays, like the Workspace's.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_model_keys', 'set_by', 'kept', null);
