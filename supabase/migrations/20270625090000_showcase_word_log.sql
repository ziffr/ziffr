-- Access Words over the API, revocation and the visit log (spec 0101 ticket 10; decisions 36 to 40; GLOSSARY: Access Word, Showcase Visit).
--  1. A Partner that is suspended, or a Showcase that is gone, opens nothing: `showcase_partner_open` is part of every session check, so
--     a suspended Partner's visits end on their next request and a word of a torn-down Showcase gives the same answer as a wrong one.
--  2. A word may carry a lookup tag (the Partner's own reference, never shown to a visitor).
--  3. The visit log (decision 38): one row per visit, kept 90 days (decisions 39, 40): a label, when it opened, the persona it started as,
--     the personas it switched to, a count per area, and a class of device. It holds NO network address, NO user agent and no tracker.
--     No `workspace_id`; it is read and written by the core through the service role only. Add-only.
create function showcase_partner_open(p_showcase text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p.status = 'active' from showcases s join showcase_partners p on p.id = s.partner_id where s.showcase_id = p_showcase), true)
$$;

alter table showcase_access_words add column lookup_tag text check (lookup_tag is null or lookup_tag ~ '^[A-Za-z0-9._:/@+-]{1,64}$');

create table showcase_visit_log (
  visit_id uuid primary key default gen_random_uuid(),
  showcase_id text not null check (showcase_id ~ '^[a-z][a-z0-9-]{0,39}$'),
  -- The word's label, or "Sign-in link": the operator's own words, never a visitor's.
  label text not null check (char_length(label) between 1 and 80),
  lookup_tag text check (lookup_tag is null or char_length(lookup_tag) <= 64),
  opened_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- Made-up people's names (they are not real people): the one it started as, and those it switched to.
  started_as text not null check (char_length(started_as) <= 120),
  switched_to text[] not null default '{}' check (cardinality(switched_to) <= 20),
  -- How many pages of each area were opened: {"dashboards": 3, "metrics": 1}.
  areas jsonb not null default '{}'::jsonb,
  device text not null default 'unknown' check (device in ('phone', 'tablet', 'computer', 'unknown'))
);
create index showcase_visit_log_showcase on showcase_visit_log (showcase_id, opened_at desc);
create index showcase_visit_log_opened on showcase_visit_log (opened_at);
alter table showcase_visit_log enable row level security;
revoke all on showcase_visit_log from public, anon, authenticated;

alter table showcase_visit_sessions add column visit_id uuid references showcase_visit_log (visit_id) on delete set null;

-- The areas a page is counted under; anything else is "other". A fixed list, so a path never becomes a key.
create function showcase_visit_touch(p_session_hash text, p_area text, p_device text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v uuid;
  a text := case when p_area in ('home', 'dashboards', 'metrics', 'decks', 'content', 'schedule', 'workflows', 'team', 'search', 'settings') then p_area else 'other' end;
  d text := case when p_device in ('phone', 'tablet', 'computer') then p_device else 'unknown' end;
begin
  select s.visit_id into v from showcase_visit_sessions s where s.secret_hash = p_session_hash and s.revoked_at is null and s.expires_at > now();
  if v is null then return; end if;
  update showcase_visit_log set last_seen_at = now(), areas = jsonb_set(areas, array[a], to_jsonb(coalesce((areas ->> a)::int, 0) + 1)), device = case when device = 'unknown' then d else device end where visit_id = v;
end $$;

-- Whatever is older than 90 days goes (decision 40); called with every new visit, and by the core when a Showcase is deleted.
create function showcase_visit_log_purge(p_showcase text default null) returns void language sql security definer set search_path = public as $$
  delete from showcase_visit_log where opened_at < now() - interval '90 days' or (p_showcase is not null and showcase_id = p_showcase)
$$;

-- A link's session, now with its log row and the Partner check.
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
  perform showcase_visit_log_purge(null);
  insert into showcase_visit_log (showcase_id, label, started_as) values (l.showcase_id, 'Sign-in link', left((select name from profiles where id = l.person_id), 120)) returning visit_id into v;
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at, visit_id) values (p_session_hash, l.showcase_id, l.person_id, l.made_by, due, v);
  return query select l.person_id, l.start_workspace, l.showcase_id, due, l.made_by;
end $$;

create or replace function showcase_word_redeem(p_hash text, p_session_hash text, p_hours int, p_address_key text)
returns table (person_id text, workspace_id uuid, showcase_id text, expires_at timestamptz, made_by text, word_id uuid)
language plpgsql security definer set search_path = public as $$
declare
  w showcase_access_words;
  ws uuid;
  due timestamptz;
  v uuid;
begin
  if p_hours is null or p_hours < 1 or p_hours > 12 then return; end if;
  if p_address_key is null or char_length(p_address_key) <> 64 then return; end if;
  select * into w from showcase_access_words k where k.word_hash = p_hash and k.revoked_at is null and k.expires_at > now() for update;
  if not found then return; end if;
  ws := showcase_visitable(w.person_id, w.showcase_id);
  if ws is null or not showcase_partner_open(w.showcase_id) then return; end if;
  delete from showcase_visit_sessions s where s.expires_at < now() - interval '1 day';
  if (select count(*) from showcase_visit_sessions s where s.showcase_id = w.showcase_id and s.revoked_at is null and s.expires_at > now()) >= 500 then return; end if;
  if (select count(*) from showcase_visit_sessions s where s.word_id = w.id and s.address_key is not null and s.created_at > now() - interval '1 hour') >= 20 then return; end if;
  if (select count(*) from showcase_visit_sessions s where s.address_key = p_address_key and s.created_at > now() - interval '1 hour') >= 10 then return; end if;
  due := least(now() + make_interval(hours => p_hours), w.expires_at);
  perform showcase_visit_log_purge(null);
  -- The log row holds the word's label and tag and the persona's name; the address key stays on the session row only (it is deleted with it).
  insert into showcase_visit_log (showcase_id, label, lookup_tag, started_as) values (w.showcase_id, w.label, w.lookup_tag, left((select name from profiles where id = w.person_id), 120)) returning visit_id into v;
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at, word_id, address_key, visit_id)
    values (p_session_hash, w.showcase_id, w.person_id, coalesce(w.made_by, 'erased'), due, w.id, p_address_key, v);
  update showcase_access_words set last_used_at = now(), uses = uses + 1 where id = w.id;
  return query select w.person_id, ws, w.showcase_id, due, coalesce(w.made_by, 'erased'), w.id;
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
  if not found or showcase_visitable(s.person_id, s.showcase_id) is null or not showcase_partner_open(s.showcase_id) then return; end if;
  if s.word_id is not null and not exists (select 1 from showcase_access_words a where a.id = s.word_id and a.revoked_at is null and a.expires_at > now()) then return; end if;
  ws := showcase_visitable(p_to, s.showcase_id);
  if ws is null then return; end if;
  update showcase_visit_sessions set revoked_at = now() where id = s.id;
  due := least(now() + make_interval(hours => p_hours), s.expires_at);
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at, word_id, visit_id) values (p_new_hash, s.showcase_id, p_to, s.made_by, due, s.word_id, s.visit_id);
  if s.visit_id is not null then
    update showcase_visit_log set switched_to = (select array_agg(n) from (select distinct n from unnest(switched_to || coalesce((select left(name, 120) from profiles where id = p_to), '')) n limit 20) x) where visit_id = s.visit_id and cardinality(switched_to) < 20;
  end if;
  return query select p_to, ws, due;
end $$;

create or replace function showcase_visit_check(p_session_hash text)
returns table (person_id text, showcase_id text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.person_id, s.showcase_id, s.expires_at from showcase_visit_sessions s
   where s.secret_hash = p_session_hash and s.revoked_at is null and s.expires_at > now()
     and showcase_visitable(s.person_id, s.showcase_id) is not null
     and showcase_partner_open(s.showcase_id)
     and (s.word_id is null or exists (select 1 from showcase_access_words a where a.id = s.word_id and a.revoked_at is null and a.expires_at > now()))
$$;

revoke execute on function showcase_partner_open(text), showcase_visit_touch(text, text, text), showcase_visit_log_purge(text) from public, anon, authenticated;
grant execute on function showcase_partner_open(text), showcase_visit_touch(text, text, text), showcase_visit_log_purge(text) to service_role;

-- Decision 36: where "Talk to us" goes. The Partner sets it (an https address); none means the default (ziffr.net/contact), chosen in the app.
alter table showcase_partners add column talk_url text check (talk_url is null or talk_url ~ '^https://[^[:space:]<>"]{4,200}$');

-- Erasing a person: the log holds names of made-up people only and the operator's labels, so nothing in it is a real person's.
