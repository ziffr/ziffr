-- Admin sessions (spec 0084 ticket B2b, Security 4; GLOSSARY: Admin Address, Installation Admin).
-- The app and the Admin Address share one sign-in service, so a session id (the signed `session_id` claim of the access
-- token) is registered here when a person signs in AT the Admin Address. At that address only a registered session counts,
-- for at most 8 hours and 30 minutes idle; at the app's address a registered session counts for nothing. So a token copied
-- from one address is refused at the other. Only the server (service role) reaches the table and the functions.
create table if not exists admin_sessions (
  session_id uuid primary key,
  auth_user_id uuid not null,
  started_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  ended_at timestamptz
);
alter table admin_sessions enable row level security;
revoke all on table admin_sessions from public, anon, authenticated;
create index if not exists admin_sessions_user_idx on admin_sessions (auth_user_id);

-- Erasing a person (spec 0071) removes their sign-in, and these rows go with it (on delete cascade above). The column holds
-- the sign-in id, not the profile id, so the generic row loop of erase_person_rows (it compares the profile id) cannot reach it.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('admin_sessions', 'auth_user_id', 'erased', 'statement');

-- Registers a session made at the Admin Address. Sessions of one account that ended long ago are swept.
create or replace function admin_session_begin(p_session uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from admin_sessions where started_at < now() - interval '3 days';
  insert into admin_sessions (session_id, auth_user_id) values (p_session, p_user) on conflict (session_id) do nothing;
end $$;

-- The audit line of a session event, by the person's id (ids only); nothing when the account has no person.
create or replace function admin_session_audit(p_user uuid, p_kind text, p_subject text) returns void language plpgsql security definer set search_path = public as $$
declare who record;
begin
  select id, left(coalesce(nullif(trim(name), ''), 'Someone'), 120) as name into who from profiles where auth_user_id = p_user limit 1;
  if not found then return; end if;
  insert into installation_audit_events (actor_id, actor_name, kind, subject) values (left(who.id::text, 64), who.name, p_kind, p_subject);
end $$;

-- Whether a session may be used on one side: 'ok', 'unknown' (not registered, at the Admin Address), 'expired' (over 8 hours
-- or idle over 30 minutes: ended now, with a line in the audit), 'ended', 'other_side' (registered, at the app's address).
-- Where the account differs from the registered one nothing is allowed.
create or replace function admin_session_check(p_session uuid, p_user uuid, p_side text, p_idle_min int default 30, p_max_hours int default 8)
returns text language plpgsql security definer set search_path = public as $$
declare s admin_sessions;
begin
  if p_side not in ('admin', 'app') then return 'unknown'; end if;
  select * into s from admin_sessions where session_id = p_session for update;
  if not found then return case when p_side = 'app' then 'ok' else 'unknown' end; end if;
  if s.auth_user_id <> p_user then return 'unknown'; end if;
  if p_side = 'app' then return 'other_side'; end if;
  if s.ended_at is not null then return 'ended'; end if;
  if now() - s.started_at > make_interval(hours => p_max_hours) or now() - s.last_seen_at > make_interval(mins => p_idle_min) then
    update admin_sessions set ended_at = now() where session_id = p_session;
    -- The sign-in service's session goes too (its refresh tokens with it), so the token cannot be replayed at the app's address
    -- after the sweep of old rows.
    delete from auth.sessions where id = p_session;
    perform admin_session_audit(p_user, 'session.expired', null);
    return 'expired';
  end if;
  -- Written at most once a minute: the idle limit is 30 minutes, so that is exact enough.
  if now() - s.last_seen_at > interval '1 minute' then update admin_sessions set last_seen_at = now() where session_id = p_session; end if;
  return 'ok';
end $$;

-- Ends one registered session of the account (signing out at the Admin Address), with its line.
create or replace function admin_session_end(p_session uuid, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  update admin_sessions set ended_at = now() where session_id = p_session and auth_user_id = p_user and ended_at is null;
  if found then
    delete from auth.sessions where id = p_session and user_id = p_user;
    perform admin_session_audit(p_user, 'session.signed_out', null);
  end if;
end $$;

-- Ends every session of an account on both addresses: the sign-in service's sessions and refresh tokens go, and every
-- registered admin session is ended. The audit line is made in the same transaction.
create or replace function admin_sign_out_everywhere(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  delete from auth.sessions where user_id = p_user;
  delete from auth.refresh_tokens where user_id = p_user::text;
  update admin_sessions set ended_at = coalesce(ended_at, now()) where auth_user_id = p_user;
  perform admin_session_audit(p_user, 'session.signed_out_everywhere', null);
end $$;

do $$
declare f text;
begin
  foreach f in array array['admin_session_begin(uuid, uuid)', 'admin_session_audit(uuid, text, text)', 'admin_session_check(uuid, uuid, text, int, int)', 'admin_session_end(uuid, uuid)', 'admin_sign_out_everywhere(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
