-- Showcase proof of work (spec 0101 decision 34): a solved puzzle counts once. The hash of a used challenge is kept until the
-- challenge would have expired anyway; nothing else is kept (no address, no word). Reached only by the service role.
create table showcase_work_used (
  challenge_hash text primary key,
  expires_at timestamptz not null
);
alter table showcase_work_used enable row level security;
revoke all on showcase_work_used from public, anon, authenticated;

-- True the first time a challenge hash is offered, false after; expired rows are swept on the way.
create or replace function showcase_work_use(p_hash text, p_expires timestamptz) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  delete from showcase_work_used where expires_at < now();
  insert into showcase_work_used (challenge_hash, expires_at) values (p_hash, p_expires) on conflict do nothing;
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function showcase_work_use(text, timestamptz) from public, anon, authenticated;
grant execute on function showcase_work_use(text, timestamptz) to service_role;
grant all on showcase_work_used to service_role;

-- The visit log's 90-day purge also runs from the nightly job (see showcase_visit_log_purge): nothing more to add here.
