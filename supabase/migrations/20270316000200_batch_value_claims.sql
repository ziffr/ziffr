-- The values a call with several claims against its key's day (spec 0077, ticket #1547; GLOSSARY: Access Key). Add-only.

-- A call with several values claims all of them in one locked step before it takes any, and sets the claim to what
-- counted when it is done; one that stopped part way stays counted as claimed. The row is that call's count: its
-- Access Log entry counts none, so no value is counted twice. Rows go with their key, old ones with its next claim.
create table public.api_value_claims (
  id bigint generated always as identity primary key,
  key_id bigint not null references public.access_keys(id) on delete cascade,
  at timestamptz not null default now(),
  submitted integer not null check (submitted >= 0)
);
create index on public.api_value_claims (key_id, at desc);
-- Only the service role reads and writes them (the core).
alter table public.api_value_claims enable row level security;
revoke all on public.api_value_claims from public, anon, authenticated;
grant select, insert, update, delete on public.api_value_claims to service_role;

-- The day's count, and the time at which room frees up, now take in the claims as well as the Access Log.
create or replace function public.key_values_total(p_key bigint, p_since timestamptz) returns bigint
language sql stable set search_path = public as $$
  select (select coalesce(sum(submitted), 0) from access_log where key_id = p_key and submitted > 0 and at > p_since)::bigint
    + (select coalesce(sum(submitted), 0) from api_value_claims where key_id = p_key and submitted > 0 and at > p_since)::bigint
$$;

create or replace function public.key_values_free_at(p_key bigint, p_since timestamptz, p_need bigint) returns timestamptz
language sql stable set search_path = public as $$
  select min(at) from (
    select at, sum(submitted) over (order by at, source, id) as running
    from (
      select at, 1 as source, id, submitted from access_log where key_id = p_key and submitted > 0 and at > p_since
      union all
      select at, 2 as source, id, submitted from api_value_claims where key_id = p_key and submitted > 0 and at > p_since
    ) counted
  ) r where running >= p_need
$$;

-- The claim's id, or -1 when p_items more would cross p_limit in 24 hours. One claim of a key runs at a time, so each
-- sees those before it.
create function public.claim_key_values(p_key bigint, p_items integer, p_limit integer) returns bigint
language plpgsql set search_path = public as $$
declare
  claim bigint;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-value-claim:' || p_key));
  if key_values_total(p_key, now() - interval '24 hours') + p_items > p_limit then
    return -1;
  end if;
  insert into api_value_claims (key_id, submitted) values (p_key, p_items) returning id into claim;
  delete from api_value_claims where key_id = p_key and at < now() - interval '2 days';
  return claim;
end $$;
revoke execute on function public.claim_key_values(bigint, integer, integer) from public, anon, authenticated;
grant execute on function public.claim_key_values(bigint, integer, integer) to service_role;
grant execute on function public.key_values_total(bigint, timestamptz), public.key_values_free_at(bigint, timestamptz, bigint) to service_role;
