-- The second factor of Installation Admins was removed (owner decision 2026-12-29, spec 0084 note). This drops what only
-- it used. The "MFA verification attempt" function stays as an empty answer: a server whose authentication service is
-- still configured to call it (an older compose file, a hosted dashboard setting) keeps working whichever of the two is
-- updated first. Past audit lines stay; the audit is add-only. Network addresses are still cleared after 90 days.
-- The app of an earlier release calls these functions, so it may no longer start on this database.
select public.raise_minimum_app_version('0.58.0');

create or replace function second_factor_verification_hook(event jsonb) returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object('decision', 'continue')
$$;
revoke execute on function second_factor_verification_hook(jsonb) from public, anon, authenticated;
grant execute on function second_factor_verification_hook(jsonb) to supabase_auth_admin, service_role;

drop function if exists second_factor_attempt(text, inet, int, int, int, int);
drop function if exists second_factor_locked_until(text, int, int, int);
drop function if exists allow_second_factor_setup(text, uuid, int);
drop table if exists second_factor_setups;
drop index if exists installation_audit_events_second_factor_idx;

-- Authenticator apps already set up are removed too. While an account has one, the authentication service asks for its
-- code before the address or password may be changed, and nothing in Ziffr can give one any more.
do $$
begin
  delete from auth.mfa_factors where factor_type = 'totp';
exception when insufficient_privilege then
  raise notice 'Stored authenticator apps could not be removed; remove them in the authentication service.';
end $$;
