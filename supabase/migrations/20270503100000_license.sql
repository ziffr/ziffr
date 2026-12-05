-- The License and the Installation ID (spec 0087 ticket 3; GLOSSARY: License, Installation ID). Two one-row tables, read and written
-- only by the core (service role): row level security is on with no policy, so the browser roles see nothing.
-- No table here has a workspace_id, so none gets the demo guard, and none refers to memberships, workspaces or profiles.

-- The Installation ID: made once, here, so a restore or a database move keeps it (never read from the environment or a setting).
create table installation_identity (
  singleton boolean primary key default true check (singleton),
  id uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table installation_identity enable row level security;
revoke all on table installation_identity from public, anon, authenticated;
insert into installation_identity (singleton) values (true) on conflict do nothing;

-- The License held now: the signed text (re-verified on every read, never trusted for its numbers), the highest issue time and
-- number ever installed (so a clock set back or an older file never gives the past back), and who installed it.
create table installation_license (
  singleton boolean primary key default true check (singleton),
  jws text not null check (length(jws) <= 8192),
  jti uuid not null,
  serial bigint not null check (serial >= 0),
  sub_kind text not null check (sub_kind in ('installation', 'operator')),
  iat bigint not null check (iat >= 0),
  exp bigint not null check (exp > iat),
  high_water_iat bigint not null check (high_water_iat >= 0),
  high_water_serial bigint not null check (high_water_serial >= 0),
  installed_by text,
  installed_at timestamptz not null default now(),
  expired_noted boolean not null default false
);
alter table installation_license enable row level security;
revoke all on table installation_license from public, anon, authenticated;

-- Erasing a person (spec 0071): the License stays, the name of who installed it goes.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('installation_license', 'installed_by', 'erased', 'value');
