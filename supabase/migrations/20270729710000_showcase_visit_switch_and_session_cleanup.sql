-- Showcase Visit follow-ups (GLOSSARY: Showcase Visit; #2408, lows from the security review of #2403). Add-only; no demo row is touched.
-- 1. The session check itself asks whether Showcases are switched on, so a visit cookie that outlives the switch counts for
--    nothing anywhere the database is asked (the middleware asks only this function).
-- 2. Sessions that are over are deleted a day later, on every redeem and switch, and one visit switches person at most 200
--    times: each switch writes a row, which was unbounded.

alter table showcase_visit_sessions add column switches int not null default 0;

-- Ended or expired for more than a day: nothing reads it (the hourly word limits look back one hour).
create function showcase_visit_sessions_purge() returns void language sql security definer set search_path = public as $$
  delete from showcase_visit_sessions where expires_at < now() - interval '1 day' or revoked_at < now() - interval '1 day'
$$;
revoke all on function showcase_visit_sessions_purge() from public, anon, authenticated;
grant execute on function showcase_visit_sessions_purge() to service_role;

create or replace function showcase_visit_check(p_session_hash text)
returns table (person_id text, showcase_id text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.person_id, s.showcase_id, s.expires_at from showcase_visit_sessions s
   where s.secret_hash = p_session_hash and s.revoked_at is null and s.expires_at > now()
     -- The words the core reads ZIFFR_SHOWCASES with (showcase-switch.ts).
     and exists (select 1 from installation_settings i where i.name = 'ZIFFR_SHOWCASES' and lower(i.value) ~ '^\s*(true|1|yes)\s*$')
     and showcase_visitable(s.person_id, s.showcase_id) is not null
     and showcase_partner_open(s.showcase_id)
     and (s.word_id is null or exists (select 1 from showcase_access_words a where a.id = s.word_id and a.revoked_at is null and a.expires_at > now()))
$$;

create or replace function showcase_visit_redeem(p_hash text, p_session_hash text, p_hours int)
returns table (person_id text, workspace_id uuid, showcase_id text, expires_at timestamptz, made_by text)
language plpgsql security definer set search_path = public as $$
declare
  l showcase_visit_links;
  due timestamptz;
  v uuid;
begin
  if p_hours is null or p_hours < 1 or p_hours > 12 then return; end if;
  select * into l from showcase_visit_links k where k.token_hash = p_hash and k.used_at is null and k.expires_at > now() for update;
  if not found then return; end if;
  update showcase_visit_links set used_at = now() where id = l.id;
  if showcase_visitable(l.person_id, l.showcase_id) is distinct from l.start_workspace or not showcase_partner_open(l.showcase_id) then return; end if;
  due := now() + make_interval(hours => p_hours);
  perform showcase_visit_sessions_purge();
  perform showcase_visit_log_purge(null);
  insert into showcase_visit_log (showcase_id, label, started_as) values (l.showcase_id, 'Sign-in link', left((select name from profiles where id = l.person_id), 120)) returning visit_id into v;
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at, visit_id) values (p_session_hash, l.showcase_id, l.person_id, l.made_by, due, v);
  return query select l.person_id, l.start_workspace, l.showcase_id, due, l.made_by;
end $$;

create or replace function showcase_visit_switch(p_session_hash text, p_new_hash text, p_to text, p_hours int)
returns table (person_id text, workspace_id uuid, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  s showcase_visit_sessions;
  ws uuid;
  due timestamptz;
begin
  if p_hours is null or p_hours < 1 or p_hours > 12 then return; end if;
  select * into s from showcase_visit_sessions k where k.secret_hash = p_session_hash and k.revoked_at is null and k.expires_at > now() for update;
  if not found or s.switches >= 200 or showcase_visitable(s.person_id, s.showcase_id) is null or not showcase_partner_open(s.showcase_id) then return; end if;
  if s.word_id is not null and not exists (select 1 from showcase_access_words a where a.id = s.word_id and a.revoked_at is null and a.expires_at > now()) then return; end if;
  ws := showcase_visitable(p_to, s.showcase_id);
  if ws is null then return; end if;
  update showcase_visit_sessions set revoked_at = now() where id = s.id;
  perform showcase_visit_sessions_purge();
  due := least(now() + make_interval(hours => p_hours), s.expires_at);
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at, word_id, visit_id, switches) values (p_new_hash, s.showcase_id, p_to, s.made_by, due, s.word_id, s.visit_id, s.switches + 1);
  if s.visit_id is not null then
    update showcase_visit_log set switched_to = (select array_agg(n) from (select distinct n from unnest(switched_to || coalesce((select left(name, 120) from profiles where id = p_to), '')) n limit 20) x) where visit_id = s.visit_id and cardinality(switched_to) < 20;
  end if;
  return query select p_to, ws, due;
end $$;

revoke execute on function showcase_visit_check(text), showcase_visit_redeem(text, text, int), showcase_visit_switch(text, text, text, int) from public, anon, authenticated;
grant execute on function showcase_visit_check(text), showcase_visit_redeem(text, text, int), showcase_visit_switch(text, text, text, int) to service_role;
