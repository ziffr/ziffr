-- Setting up a first second factor needs a fresh sign-in, in the authentication service too (spec 0084; GLOSSARY: Second
-- Factor, Installation Admin). The app checks the age of the sign-in and then notes the factor here; the service's
-- "MFA verification attempt" hook verifies a factor for the first time only while that note is live. Where the hook is not
-- switched on, the note is written and never read. A note holds a factor's id and a time, nothing about a person, so
-- erasing a person or account needs nothing here: it expires, and the next set-up removes expired ones.
create table second_factor_setups (
  factor_id uuid primary key,
  expires_at timestamptz not null
);
alter table second_factor_setups enable row level security;
revoke all on table second_factor_setups from public, anon, authenticated;

-- Notes one allowed set-up, only for an unverified factor of this person's own account while it has no verified one.
-- Answers whether it did. Call it only after the check of the sign-in's age (packages/core, admin-second-factor.ts).
create or replace function allow_second_factor_setup(p_person text, p_factor uuid, p_minutes int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  delete from second_factor_setups where expires_at <= now();
  insert into second_factor_setups (factor_id, expires_at)
    select f.id, now() + make_interval(mins => p_minutes) from auth.mfa_factors f join profiles p on p.auth_user_id = f.user_id
    where p.id = p_person and f.id = p_factor and f.status = 'unverified'
      and not exists (select 1 from auth.mfa_factors v where v.user_id = f.user_id and v.status = 'verified')
  on conflict (factor_id) do update set expires_at = excluded.expires_at;
  return found;
end $$;
revoke execute on function allow_second_factor_setup(text, uuid, int) from public, anon, authenticated;
grant execute on function allow_second_factor_setup(text, uuid, int) to service_role;

-- The hook as before (20270421100000), with the check of a set-up first. It runs as its owner, so the service's role
-- needs no grant on the table.
create or replace function second_factor_verification_hook(event jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare person text; who text; locked timestamptz; tried int; seen int; wrong boolean;
begin
  -- A factor not verified yet is being set up: only a set-up Ziffr allowed, and only until it expires.
  if exists (select 1 from auth.mfa_factors f where f.id = (event->>'factor_id')::uuid and f.status = 'unverified'
      and not exists (select 1 from second_factor_setups s where s.factor_id = f.id and s.expires_at > now())) then
    return jsonb_build_object('decision', 'reject', 'message', 'Setting up needs a new sign-in. Sign in again, then set it up.');
  end if;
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
