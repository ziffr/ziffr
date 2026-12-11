-- Showcase service, ticket 7 (spec 0101 decisions 24 to 27): expiry, warnings and the nightly reset. Service role only, as the tables
-- it adds to. No demo row is touched (ziffr.demo_seed is not set): no table here has a workspace_id the demo guard watches.

-- 1. What the nightly reset needs to remember about a Showcase: the last day it was queued for (the quiet hour's own day), how often
-- a visitor made it wait (after two skips it is reset anyway), when it may be looked at again, why it needs attention, and the
-- report of its last reset (what was rebuilt, how long).
alter table showcases
  add column nightly_day date,
  add column nightly_skips integer not null default 0 check (nightly_skips between 0 and 10),
  add column nightly_not_before timestamptz,
  add column attention text check (char_length(attention) <= 300),
  add column last_reset_at timestamptz,
  add column reset_report jsonb;

-- 2. When a visitor last used a session (decision 26: "a visitor active in the last 10 minutes"). Written at most once a minute.
alter table showcase_visit_sessions add column last_seen_at timestamptz;

create or replace function showcase_visit_check(p_session_hash text)
returns table (person_id text, showcase_id text, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  update showcase_visit_sessions s set last_seen_at = now()
   where s.secret_hash = p_session_hash and s.revoked_at is null and s.expires_at > now() and (s.last_seen_at is null or s.last_seen_at < now() - interval '1 minute');
  return query
  select s.person_id, s.showcase_id, s.expires_at from showcase_visit_sessions s
   where s.secret_hash = p_session_hash and s.revoked_at is null and s.expires_at > now()
     and showcase_visitable(s.person_id, s.showcase_id) is not null
     and (s.word_id is null or exists (select 1 from showcase_access_words a where a.id = s.word_id and a.revoked_at is null and a.expires_at > now()));
end $$;
revoke all on function showcase_visit_check(text) from public, anon, authenticated;
grant execute on function showcase_visit_check(text) to service_role;

-- 3. The tables that carry a Showcase's or a Partner's rows (a column named showcase_id, showcase_uuid or partner_id). The expiry's
-- test compares this list with the tables it knows, so a table added later must be decided there: what an expired Showcase leaves behind.
create function showcase_tables_with_owner_columns() returns table (table_name text) language sql stable security definer set search_path = public as $$
  select distinct c.table_name::text from information_schema.columns c
   join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
   where c.table_schema = 'public' and c.column_name in ('showcase_id', 'showcase_uuid', 'partner_id')
   order by 1
$$;
revoke all on function showcase_tables_with_owner_columns() from public, anon, authenticated;
grant execute on function showcase_tables_with_owner_columns() to service_role;

-- 4. The nightly reset queues under one lock: two app instances cannot both see "no reset is going" and fill both job slots. Any
-- reset counts, one a person asked for too (the Installation has two slots and the second is left to what Partners ask for).
create function showcase_nightly_queue(p_showcase uuid, p_max_workspaces integer, p_max_total integer)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('showcase_nightly_queue'));
  if exists (select 1 from showcase_jobs where kind = 'reset' and state in ('queued', 'running')) then
    raise exception using errcode = 'ZF4S2', message = 'showcase_nightly_busy';
  end if;
  return showcase_job_queue(p_showcase, 'reset', null, 1000000, p_max_workspaces, p_max_total);
end $$;
revoke all on function showcase_nightly_queue(uuid, integer, integer) from public, anon, authenticated;
grant execute on function showcase_nightly_queue(uuid, integer, integer) to service_role;
