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

-- A push replaces a Size's values or an account's overrides in one transaction, so a failed insert never leaves them
-- half replaced. Called only by the core with the service role.
create function feature_access_set_size(p_size text, p_values jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  delete from feature_access_sizes where size = p_size;
  insert into feature_access_sizes (size, key, value) select p_size, e.key, e.value from jsonb_each(p_values) e;
end $$;

create function feature_access_set_account(p_person text, p_size text, p_overrides jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  insert into feature_access_accounts (person_id, size, set_at) values (p_person, p_size, now())
    on conflict (person_id) do update set size = excluded.size, set_at = excluded.set_at;
  delete from feature_access_overrides where person_id = p_person;
  insert into feature_access_overrides (person_id, key, value, reason, ends_at)
    select p_person, o->>'key', o->'value', o->>'reason', nullif(o->>'endsAt', '')::timestamptz from jsonb_array_elements(p_overrides) o;
end $$;

revoke all on function feature_access_set_size(text, jsonb), feature_access_set_account(text, text, jsonb) from public, anon, authenticated;
grant execute on function feature_access_set_size(text, jsonb), feature_access_set_account(text, text, jsonb) to service_role;

-- Erasing a person (spec 0071): their Account row and Overrides go with the profile (on delete cascade), so each is listed as erased.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('feature_access_accounts', 'person_id', 'erased', 'row'),
  ('feature_access_overrides', 'person_id', 'erased', 'row');
