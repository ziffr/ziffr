-- Second factor of Installation Admins (spec 0084 ticket B3; GLOSSARY: Second Factor, Installation Admin).
-- 1. The audit's connecting address becomes a real inet (the audit is add-only, so a malformed text could never be
--    corrected), and addresses older than 90 days are cleared by a job: refused attempts may carry anyone's address.
-- 2. Counting of code attempts: 5 a person in 10 minutes lock their admin pages for 15 minutes, 20 an hour per address.
--    Counted from the audit's own lines, in one locked step with the line that records the attempt.

-- Tolerant and repeatable: a column that does not exist is made as inet; one that exists as text (an earlier migration made
-- it so) is converted, a malformed old value becoming empty instead of failing the migration.
create or replace function pg_temp.ziffr_inet_or_null(t text) returns inet language plpgsql immutable as $$
begin
  return nullif(btrim(t), '')::inet;
exception when others then
  return null;
end;
$$;
do $$
declare kind text;
begin
  select data_type into kind from information_schema.columns where table_schema = 'public' and table_name = 'installation_audit_events' and column_name = 'network_address';
  if kind is null then
    alter table installation_audit_events add column network_address inet;
  elsif kind <> 'inet' then
    alter table installation_audit_events drop constraint if exists installation_audit_events_network_address_check;
    alter table installation_audit_events alter column network_address type inet using pg_temp.ziffr_inet_or_null(network_address);
  end if;
end;
$$;

-- The audit stays add-only; the one change it allows is the address of an old line being cleared, by the function below.
create or replace function installation_audit_add_only() returns trigger language plpgsql set search_path = public as $$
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

-- The same limits inside the authentication service. The web app counts a code attempt before it asks the service, but a thief
-- holding a session at assurance level aal1 can call the service's /factors/{id}/challenge and /verify directly and never meet
-- that count. The service's "MFA verification attempt" hook (GoTrue; hosted Supabase: Authentication > Hooks, switched on by
-- hand) calls this on every verify. It refuses while the person is locked and counts a wrong code as an attempt, unless the
-- web app has just written the line for that very attempt (a 'second_factor.tried' line without a 'second_factor.hook_seen'
-- line of its own in the last 30 seconds), so one attempt through the app counts once. Fails closed: an error rejects.
create or replace function second_factor_verification_hook(event jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare person text; who text; locked timestamptz; tried int; seen int; wrong boolean;
begin
  select id, left(coalesce(nullif(trim(name), ''), 'Someone'), 120) into person, who from profiles where auth_user_id = (event->>'user_id')::uuid;
  -- Someone with no profile has no Installation page to lock.
  if person is null then return jsonb_build_object('decision', 'continue'); end if;
  perform pg_advisory_xact_lock(hashtextextended('second_factor:' || person, 0));
  locked := second_factor_locked_until(person);
  if locked is not null and locked > now() then
    return jsonb_build_object('decision', 'reject', 'message', 'Too many wrong codes. Try again in a while.');
  end if;
  wrong := coalesce((event->>'valid')::boolean, false) = false;
  select count(*) filter (where kind = 'second_factor.tried'), count(*) filter (where kind = 'second_factor.hook_seen') into tried, seen
    from installation_audit_events where actor_id = person and kind in ('second_factor.tried', 'second_factor.hook_seen') and at > now() - interval '30 seconds';
  if wrong and tried <= seen then
    insert into installation_audit_events (actor_id, actor_name, kind) values (person, who, 'second_factor.tried');
  end if;
  insert into installation_audit_events (actor_id, actor_name, kind) values (person, who, 'second_factor.hook_seen');
  locked := second_factor_locked_until(person);
  if locked is not null and locked > now() then
    return jsonb_build_object('decision', 'reject', 'message', 'Too many wrong codes. Try again in a while.');
  end if;
  return jsonb_build_object('decision', 'continue');
exception when others then
  return jsonb_build_object('decision', 'reject', 'message', 'That did not work. Try again.');
end;
$$;
revoke execute on function second_factor_verification_hook(jsonb) from public, anon, authenticated;
grant execute on function second_factor_verification_hook(jsonb) to supabase_auth_admin, service_role;
grant usage on schema public to supabase_auth_admin;
