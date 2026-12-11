-- Showcase Partner sign-in (spec 0101, ticket 13, decision 35; GLOSSARY: Showcase Partner, Showcase Builder, Showcase Admin): a
-- Showcase-only Installation takes no real sign-in, and the people of a Partner have a profile and no sign-in account. A Builder or
-- Admin comes to the Partner's screen by a one-time link, made with their Showcase Key (or by the operator), valid minutes, used once,
-- which opens a session for exactly that person and that Partner and for nothing else: the session is read only by the Partner's
-- screen (/showcase/partner), never as a person of a Workspace, and it ends the moment the person loses their role or the Partner is suspended.
-- Modelled on the Showcase visit tables (20270610100000): secrets are random and kept only as a SHA-256 hash, rows are read and
-- written only through the functions below by the service role (RLS on, no policy, every grant revoked). Add-only; neither table has
-- a workspace_id, so the demo guard and the Showcase tables list have nothing to decide, and no demo row is touched.

create table showcase_partner_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  person_id text not null references profiles (id) on delete cascade,
  made_by text not null check (char_length(made_by) <= 64),
  -- The Showcase Key the link was made with, when it was (the operator's command leaves it empty). The session lives only while that key does.
  key_id uuid references showcase_keys (id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  -- Minutes, never days: the longest a link lives is an hour.
  check (expires_at <= created_at + interval '1 hour')
);
create index showcase_partner_links_person on showcase_partner_links (person_id);
alter table showcase_partner_links enable row level security;

create table showcase_partner_sessions (
  id uuid primary key default gen_random_uuid(),
  secret_hash text not null unique check (secret_hash ~ '^[0-9a-f]{64}$'),
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  person_id text not null references profiles (id) on delete cascade,
  key_id uuid references showcase_keys (id) on delete cascade,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at <= created_at + interval '12 hours')
);
create index showcase_partner_sessions_person on showcase_partner_sessions (person_id);
alter table showcase_partner_sessions enable row level security;
revoke all on showcase_partner_links, showcase_partner_sessions from public, anon, authenticated;

-- One test for "may this person use this Partner's screen now": the Partner is active, the person holds a role in it, and the
-- person is a real one (not made up, not erased). A made-up person of a Showcase can never pass.
create function showcase_partner_seat(p_partner uuid, p_person text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from showcase_partners sp
      join showcase_partner_people pp on pp.partner_id = sp.id and pp.person_id = p_person
      join profiles p on p.id = pp.person_id
     where sp.id = p_partner and sp.status = 'active' and p.made_up_in is null and p.erased_at is null
       and not person_blocked(p.id)
  )
$$;

-- The credential behind a link or session is still alive: no key (the operator's command), or a key that is neither revoked nor expired
-- and that still belongs to this person and Partner.
create function showcase_partner_credential_ok(p_key uuid, p_partner uuid, p_person text) returns boolean language sql stable security definer set search_path = public as $$
  select p_key is null or exists (
    select 1 from showcase_keys k where k.id = p_key and k.partner_id = p_partner and k.person_id = p_person and k.revoked_at is null and k.expires_at > now()
  )
$$;

-- 1. Makes a link for one person of one Partner. The caller is the service role (the core decides who may ask). At most 5 links wait
-- for one person and 20 for one Partner.
create function showcase_partner_link_make(p_hash text, p_partner uuid, p_person text, p_minutes int, p_by text, p_key uuid)
returns table (expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  due timestamptz;
begin
  if p_minutes is null or p_minutes < 1 or p_minutes > 60 then raise exception using errcode = 'ZF4S1', message = 'showcase_link_minutes'; end if;
  if not showcase_partner_seat(p_partner, p_person) or not showcase_partner_credential_ok(p_key, p_partner, p_person) then raise exception using errcode = 'ZF4S1', message = 'showcase_partner_person_unknown'; end if;
  delete from showcase_partner_links where created_at < now() - interval '1 day';
  if (select count(*) from showcase_partner_links l where l.person_id = p_person and l.used_at is null and l.expires_at > now()) >= 5
     or (select count(*) from showcase_partner_links l where l.partner_id = p_partner and l.used_at is null and l.expires_at > now()) >= 20 then
    raise exception using errcode = 'ZF4S1', message = 'showcase_too_many_links';
  end if;
  due := now() + make_interval(mins => p_minutes);
  insert into showcase_partner_links (token_hash, partner_id, person_id, made_by, key_id, expires_at) values (p_hash, p_partner, p_person, left(p_by, 64), p_key, due);
  return query select due;
end $$;

-- 2. Uses a link once: the row is locked, so two uses at the same moment cannot both succeed. A link that is unknown, used or expired
-- gives no row; one whose person no longer has a seat is used up and gives no row. On success a session of `p_hours` (at most 12).
create function showcase_partner_redeem(p_hash text, p_session_hash text, p_hours int)
returns table (person_id text, partner_id uuid, expires_at timestamptz, made_by text)
language plpgsql security definer set search_path = public as $$
declare
  l showcase_partner_links;
  due timestamptz;
begin
  if p_hours is null or p_hours < 1 or p_hours > 12 then return; end if;
  select * into l from showcase_partner_links k where k.token_hash = p_hash and k.used_at is null and k.expires_at > now() for update;
  if not found then return; end if;
  update showcase_partner_links set used_at = now() where id = l.id;
  if not showcase_partner_seat(l.partner_id, l.person_id) or not showcase_partner_credential_ok(l.key_id, l.partner_id, l.person_id) then return; end if;
  delete from showcase_partner_sessions d where d.expires_at < now() - interval '1 day';
  due := now() + make_interval(hours => p_hours);
  insert into showcase_partner_sessions (secret_hash, partner_id, person_id, key_id, expires_at) values (p_session_hash, l.partner_id, l.person_id, l.key_id, due);
  return query select l.person_id, l.partner_id, due, l.made_by;
end $$;

-- 3. Who a session is: its one person and Partner, while it is not over or ended and while the person still has a seat.
create function showcase_partner_check(p_session_hash text)
returns table (person_id text, partner_id uuid, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.person_id, s.partner_id, s.expires_at from showcase_partner_sessions s
   where s.secret_hash = p_session_hash and s.revoked_at is null and s.expires_at > now() and showcase_partner_seat(s.partner_id, s.person_id) and showcase_partner_credential_ok(s.key_id, s.partner_id, s.person_id)
$$;

-- 4. Ends a session (Sign out). Nothing happens for one that is not known.
create function showcase_partner_end(p_session_hash text) returns void language sql security definer set search_path = public as $$
  update showcase_partner_sessions set revoked_at = now() where secret_hash = p_session_hash and revoked_at is null
$$;

revoke execute on function showcase_partner_seat(uuid, text), showcase_partner_credential_ok(uuid, uuid, text), showcase_partner_link_make(text, uuid, text, int, text, uuid), showcase_partner_redeem(text, text, int),
  showcase_partner_check(text), showcase_partner_end(text) from public, anon, authenticated;
grant execute on function showcase_partner_seat(uuid, text), showcase_partner_credential_ok(uuid, uuid, text), showcase_partner_link_make(text, uuid, text, int, text, uuid), showcase_partner_redeem(text, text, int),
  showcase_partner_check(text), showcase_partner_end(text) to service_role;

-- What erasing a person does with these (spec 0071): their links and sessions go with them, and so does a link they made for someone else (made_by is a required text, so the row goes, as the visitor links' does); all go with their Partner or key by cascade. key_id and partner_id are never a person.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_partner_links', 'person_id', 'erased', 'row'),
  ('showcase_partner_links', 'made_by', 'erased', 'row'),
  ('showcase_partner_sessions', 'person_id', 'erased', 'row');
