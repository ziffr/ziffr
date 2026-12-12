-- Calls of a Showcase Key, for the per-key limit of the Showcase service's admin API (spec 0101 decision 11, ticket 5, #2475;
-- GLOSSARY: Showcase Key). One row a call that was let through, no address, no path, no body: a key id and a time. Add-only; no
-- demo row (ziffr.demo_seed is not set). Read and written only by the core through the service role: Row Level Security is on
-- with no policy, and every grant is revoked from the browser's roles.

create table showcase_key_calls (
  id bigint generated always as identity primary key,
  key_id uuid not null references showcase_keys (id) on delete cascade,
  at timestamptz not null default now()
);
create index showcase_key_calls_key on showcase_key_calls (key_id, at);
alter table showcase_key_calls enable row level security;
revoke all on showcase_key_calls from public, anon, authenticated;

-- Lets one call of the key through when it has made fewer than p_limit in the last minute, and says how many seconds to wait when it
-- has not. The count and the note are one statement under a lock per key, so calls at once cannot slip past; a refused call is
-- not noted, so the wait ends by itself. Old notes of the key go; a small batch of every key's old notes goes too, so the table
-- cannot grow without bound.
create function showcase_key_admit(p_key_id uuid, p_limit integer) returns integer
language plpgsql security definer set search_path = public as $$
declare
  n integer;
  oldest timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('showcase-key-calls:' || p_key_id::text, 0));
  delete from showcase_key_calls where key_id = p_key_id and at < now() - interval '1 minute';
  delete from showcase_key_calls where id in (select id from showcase_key_calls where at < now() - interval '10 minutes' limit 50);
  select count(*), min(at) into n, oldest from showcase_key_calls where key_id = p_key_id;
  if n >= greatest(p_limit, 1) then
    return greatest(1, ceil(extract(epoch from (oldest + interval '1 minute' - now())))::integer);
  end if;
  insert into showcase_key_calls (key_id) values (p_key_id);
  return 0;
end $$;
revoke all on function showcase_key_admit(uuid, integer) from public, anon, authenticated;
grant execute on function showcase_key_admit(uuid, integer) to service_role;
