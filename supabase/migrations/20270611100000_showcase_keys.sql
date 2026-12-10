-- Showcase Keys (spec 0101, ticket 4, #2513; GLOSSARY: Showcase Key): the secret a Showcase Builder's program sends to the
-- Showcase service's admin API. Bound to one Partner and one person, never to a Workspace, so it is not an Access Key and
-- shares nothing with `access_keys`. Only the SHA-256 of the secret is stored; the secret is shown once by the core.
-- Add-only. No workspace_id and no demo row: ziffr.demo_seed is not set. Read and written only by the core through the service
-- role: Row Level Security is on with no policy and every grant is revoked from the browser's roles, as for `offers`.

create table showcase_keys (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  -- Whose rights the key has, now: its person's current role in the Partner (checked on every use, never copied here).
  person_id text not null references profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- The visible part of the key, `zsk_<prefix>_<secret>`; the lookup, never a secret.
  prefix text not null unique check (prefix ~ '^[0-9a-f]{12}$'),
  secret_hash text not null check (secret_hash ~ '^[0-9a-f]{64}$'),
  scopes text[] not null check (cardinality(scopes) between 1 and 3 and scopes <@ array['showcase:read', 'showcase:build', 'showcase:words']),
  -- Limited to one Showcase of the Partner when set; the key goes with the Showcase's record.
  showcase_id uuid references showcases (id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  revoked_by text references profiles (id) on delete set null,
  last_used_at timestamptz,
  created_by text references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (expires_at <= created_at + interval '366 days')
);
create index showcase_keys_partner on showcase_keys (partner_id);
create index showcase_keys_person on showcase_keys (person_id);
alter table showcase_keys enable row level security;

-- Wrong or unknown keys, by network address (a hash of it, never the address): the core counts the last hour before it looks at a key.
create table showcase_key_failures (
  id bigint generated always as identity primary key,
  address_key text not null check (char_length(address_key) = 64),
  at timestamptz not null default now()
);
create index showcase_key_failures_address on showcase_key_failures (address_key, at);
alter table showcase_key_failures enable row level security;

revoke all on showcase_keys, showcase_key_failures from public, anon, authenticated;

-- Notes one wrong key and says whether this address is over its limit of the last hour. The count of the hour and the note are one
-- statement under an address lock, so a flood at once cannot slip past; notes stop at 5x the limit (the wait still rises up to there,
-- as every note while blocked renews the hour) so the table cannot be filled from one address. Old notes of the address go.
create function showcase_key_wrong(p_address_key text, p_limit integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_address_key, 0));
  delete from showcase_key_failures where address_key = p_address_key and at < now() - interval '1 hour';
  -- Old notes of every address go too, a small batch a call, so the table cannot grow without bound.
  delete from showcase_key_failures where id in (select id from showcase_key_failures where at < now() - interval '24 hours' limit 50);
  select count(*) into n from showcase_key_failures where address_key = p_address_key;
  if n < greatest(p_limit, 1) * 5 then
    insert into showcase_key_failures (address_key) values (p_address_key);
    n := n + 1;
  end if;
  return n >= greatest(p_limit, 1);
end $$;
revoke all on function showcase_key_wrong(text, integer) from public, anon, authenticated;
grant execute on function showcase_key_wrong(text, integer) to service_role;

-- Whether this address is over its limit now, without noting anything.
create function showcase_key_blocked(p_address_key text, p_limit integer) returns boolean
language sql stable security definer set search_path = public as $$
  select count(*) >= greatest(p_limit, 1) from showcase_key_failures where address_key = p_address_key and at >= now() - interval '1 hour';
$$;
revoke all on function showcase_key_blocked(text, integer) from public, anon, authenticated;
grant execute on function showcase_key_blocked(text, integer) to service_role;

-- What erasing a person does with these (spec 0071): their keys go with them; names left in who made or revoked a key are erased.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_keys', 'person_id', 'erased', 'row'),
  ('showcase_keys', 'created_by', 'erased', 'value'),
  ('showcase_keys', 'revoked_by', 'erased', 'value'),
  -- A hash of a network address, not a person's own data; kept, as the Tips' address hash is.
  ('showcase_key_failures', 'address_key', 'kept', null);
