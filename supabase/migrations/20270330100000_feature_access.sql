-- Feature Access (spec 0081, ticket #1708; GLOSSARY: Feature Access, Size, Ziffr Cloud): what an account may use of a
-- feature that is not in every Size, as Ziffr Cloud pushed it. Three small tables, all set by the signed Cloud route and
-- read only by the core: the value each Size gives a key, the Size an account is booked for, and the overrides of one
-- account (each with a reason and an end date; an override replaces the Size's value). They hold no Workspace data.
-- The account is a person (the Owner of the Workspaces it covers); the keys are checked in the core's registry, not here.
-- None of these rows is demo data and none belongs to a Workspace, so the demo guard and the demo seed never touch them.
create table feature_access_sizes (
  size text not null check (char_length(size) between 1 and 60),
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,59}$'),
  -- true or false for an on/off key, a whole number for a number key.
  value jsonb not null check (jsonb_typeof(value) in ('boolean', 'number')),
  set_at timestamptz not null default now(),
  primary key (size, key)
);

create table feature_access_accounts (
  person_id text primary key references profiles(id) on delete cascade,
  size text check (size is null or char_length(size) between 1 and 60),
  set_at timestamptz not null default now()
);

create table feature_access_overrides (
  person_id text not null references profiles(id) on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,59}$'),
  value jsonb not null check (jsonb_typeof(value) in ('boolean', 'number')),
  reason text not null check (char_length(reason) between 1 and 200),
  -- After this moment the override counts for nothing; null for none.
  ends_at timestamptz,
  set_at timestamptz not null default now(),
  primary key (person_id, key)
);

alter table feature_access_sizes enable row level security;
alter table feature_access_accounts enable row level security;
alter table feature_access_overrides enable row level security;
revoke all on table feature_access_sizes, feature_access_accounts, feature_access_overrides from public, anon, authenticated;
