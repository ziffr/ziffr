-- Second factor of Installation Admins (spec 0084 ticket B3; GLOSSARY: Second Factor, Installation Admin).
-- 1. The audit's connecting address becomes a real inet (the audit is add-only, so a malformed text could never be
--    corrected), and addresses older than 90 days are cleared by a job: refused attempts may carry anyone's address.
-- 2. Counting of code attempts: 5 a person in 10 minutes lock their admin pages for 15 minutes, 20 an hour per address.
--    Counted from the audit's own lines, in one locked step with the line that records the attempt.

alter table installation_audit_events add column if not exists network_address text;
alter table installation_audit_events drop constraint if exists installation_audit_events_network_address_check;
alter table installation_audit_events alter column network_address type inet using nullif(network_address, '')::inet;

-- The audit stays add-only; the one change it allows is the address of an old line being cleared, by the function below.
create or replace function installation_audit_add_only() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and current_setting('ziffr.audit_address_cleanup', true) = 'on' and new.network_address is null
     and (to_jsonb(new) - 'network_address') = (to_jsonb(old) - 'network_address') then
    return new;
  end if;
  raise exception 'The Installation''s audit is add-only.' using errcode = 'ZF403';
end;
$$;

create or replace function installation_audit_clear_addresses(p_days int) returns int language plpgsql security definer set search_path = public as $$
declare cleared int;
begin
  if p_days is null or p_days < 1 then raise exception 'days must be at least 1'; end if;
  perform set_config('ziffr.audit_address_cleanup', 'on', true);
  update installation_audit_events set network_address = null where network_address is not null and at < now() - make_interval(days => p_days);
  get diagnostics cleared = row_count;
  return cleared;
end;
$$;
revoke execute on function installation_audit_clear_addresses(int) from public, anon, authenticated;
grant execute on function installation_audit_clear_addresses(int) to service_role;

create index if not exists installation_audit_events_second_factor_idx on installation_audit_events (actor_id, kind, at desc);
create index if not exists installation_audit_events_address_idx on installation_audit_events (network_address, kind, at desc) where network_address is not null;

-- Until when the person's admin pages are locked, or null: the latest attempt (after the last verified code) that was the
-- p_per_person-th within p_window_min minutes, plus p_lock_min minutes.
create or replace function second_factor_locked_until(p_person text, p_per_person int default 5, p_window_min int default 10, p_lock_min int default 15)
returns timestamptz language sql stable security definer set search_path = public as $$
  with v as (select coalesce(max(at), '-infinity'::timestamptz) as at from installation_audit_events where actor_id = p_person and kind = 'second_factor.verified'),
  t as (
    select e.at from installation_audit_events e, v
    where e.actor_id = p_person and e.kind = 'second_factor.tried' and e.at > v.at and e.at > now() - make_interval(mins => p_window_min + p_lock_min)
  )
  select max(t1.at) + make_interval(mins => p_lock_min) from t t1
  where (select count(*) from t t2 where t2.at <= t1.at and t2.at > t1.at - make_interval(mins => p_window_min)) >= p_per_person
$$;
revoke execute on function second_factor_locked_until(text, int, int, int) from public, anon, authenticated;
grant execute on function second_factor_locked_until(text, int, int, int) to service_role;

-- Lets one code attempt begin: 'locked' (the person is locked), 'address' (the address used up its hour) or 'ok', in which
-- case the attempt is already a line of the audit, so parallel guesses each count themselves. The line of a refusal is made
-- once per lock and once per address and hour, so a flood adds no flood of lines.
create or replace function second_factor_attempt(p_person text, p_address inet, p_per_person int default 5, p_window_min int default 10, p_lock_min int default 15, p_per_address int default 20)
returns text language plpgsql security definer set search_path = public as $$
declare locked timestamptz; who text;
begin
  perform pg_advisory_xact_lock(hashtextextended('second_factor:' || p_person, 0));
  if p_address is not null then perform pg_advisory_xact_lock(hashtextextended('second_factor_address:' || host(p_address), 0)); end if;
  select left(coalesce(nullif(trim(name), ''), 'Someone'), 120) into who from profiles where id = p_person;
  who := coalesce(who, 'Someone');
  locked := second_factor_locked_until(p_person, p_per_person, p_window_min, p_lock_min);
  if locked is not null and locked > now() then
    if not exists (select 1 from installation_audit_events where actor_id = p_person and kind = 'second_factor.locked' and at > now() - make_interval(mins => p_lock_min)) then
      insert into installation_audit_events (actor_id, actor_name, kind, network_address) values (p_person, who, 'second_factor.locked', p_address);
    end if;
    return 'locked';
  end if;
  if p_address is not null and (select count(*) from installation_audit_events where kind = 'second_factor.tried' and network_address = p_address and at > now() - interval '1 hour') >= p_per_address then
    if not exists (select 1 from installation_audit_events where kind = 'second_factor.address_limited' and network_address = p_address and at > now() - interval '1 hour') then
      insert into installation_audit_events (actor_id, actor_name, kind, network_address) values (p_person, who, 'second_factor.address_limited', p_address);
    end if;
    return 'address';
  end if;
  insert into installation_audit_events (actor_id, actor_name, kind, network_address) values (p_person, who, 'second_factor.tried', p_address);
  return 'ok';
end;
$$;
revoke execute on function second_factor_attempt(text, inet, int, int, int, int) from public, anon, authenticated;
grant execute on function second_factor_attempt(text, inet, int, int, int, int) to service_role;
