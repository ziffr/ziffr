-- Showcase visits (spec 0098, ticket 4a, #2400; GLOSSARY: Showcase Visit): a made-up person of a Showcase signs in with a one-time
-- link that someone with access to the server printed. The made-up profile is NEVER given a sign-in account: the constraint
-- profiles_made_up_cannot_be_reached stays as it is, and nothing here writes profiles.auth_user_id. A visit is a row of its own:
-- the link is stored hashed and used once, and it opens a Showcase session (a random secret, stored hashed, in a cookie that only
-- this app reads) for exactly one made-up person of exactly one Showcase. Add-only; no demo row is touched.
--
-- Neither table has a `workspace_id` column (the link keeps its start Workspace as `start_workspace`), so neither is a
-- Workspace table the demo guard or the Showcase tables list must decide on. Both are read and written only by the functions
-- below, through the service role: Row Level Security is on with no policies.

create table showcase_visit_links (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  showcase_id text not null check (showcase_id ~ '^[a-z][a-z0-9-]{0,39}$'),
  start_workspace uuid not null references workspaces (id) on delete cascade,
  person_id text not null references profiles (id) on delete cascade,
  made_by text not null check (char_length(made_by) <= 64),
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  -- Minutes, never days: the longest a link lives is an hour.
  check (expires_at <= created_at + interval '1 hour')
);
create index showcase_visit_links_showcase on showcase_visit_links (showcase_id);
alter table showcase_visit_links enable row level security;

create table showcase_visit_sessions (
  id uuid primary key default gen_random_uuid(),
  secret_hash text not null unique check (secret_hash ~ '^[0-9a-f]{64}$'),
  showcase_id text not null check (showcase_id ~ '^[a-z][a-z0-9-]{0,39}$'),
  person_id text not null references profiles (id) on delete cascade,
  made_by text not null check (char_length(made_by) <= 64),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at <= created_at + interval '12 hours')
);
create index showcase_visit_sessions_person on showcase_visit_sessions (person_id);
alter table showcase_visit_sessions enable row level security;
revoke all on showcase_visit_links, showcase_visit_sessions from public, anon, authenticated;

-- One test for "may this made-up person be visited as part of this Showcase": a made-up profile (never reachable: no account,
-- an address under .invalid), made for a Workspace that carries this Showcase's mark, and a member of it.
create function showcase_visitable(p_person text, p_showcase text) returns uuid language sql stable security definer set search_path = public as $$
  select w.id from profiles p
    join workspaces w on w.id = p.made_up_in and w.showcase_id = p_showcase
    join memberships m on m.workspace_id = w.id and m.user_id = p.id
   where p.id = p_person and p.auth_user_id is null and p.contact_workspace is null and p.erased_at is null and lower(p.email) like '%.invalid'
$$;

-- 1. Makes a link for one made-up person of one Showcase's Workspace. The caller is the service role (the core checks that the
-- asker is an Installation Admin and that Showcases are on). At most 20 links wait at once per Showcase.
create function showcase_visit_link_make(p_hash text, p_showcase text, p_slug text, p_email text, p_minutes int, p_by text)
returns table (person_id text, person_name text, workspace_id uuid, workspace_name text, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  ws uuid;
  who text;
  due timestamptz;
begin
  if p_minutes is null or p_minutes < 1 or p_minutes > 60 then raise exception using errcode = 'ZF4S1', message = 'showcase_link_minutes'; end if;
  select id into ws from workspaces where showcase_id = p_showcase and showcase_slug = p_slug;
  if ws is null then raise exception using errcode = 'ZF4S1', message = 'showcase_workspace_unknown'; end if;
  select p.id into who from profiles p where lower(p.email) = lower(p_email) and p.made_up_in = ws;
  if who is null or showcase_visitable(who, p_showcase) is distinct from ws then raise exception using errcode = 'ZF4S1', message = 'showcase_person_unknown'; end if;
  delete from showcase_visit_links where created_at < now() - interval '1 day';
  if (select count(*) from showcase_visit_links l where l.showcase_id = p_showcase and l.used_at is null and l.expires_at > now()) >= 20 then
    raise exception using errcode = 'ZF4S1', message = 'showcase_too_many_links';
  end if;
  due := now() + make_interval(mins => p_minutes);
  insert into showcase_visit_links (token_hash, showcase_id, start_workspace, person_id, made_by, expires_at) values (p_hash, p_showcase, ws, who, left(p_by, 64), due);
  return query select who, (select name from profiles where id = who), ws, (select name from workspaces where id = ws), due;
end $$;

-- 2. Uses a link once: the row is locked, so two uses at the same moment cannot both succeed. A link that is unknown, used or
-- expired gives no row; one whose person is no longer a visitable made-up person of its Showcase is used up and gives no row.
-- On success a session of `p_hours` (at most 12) is made for that one person and Showcase.
create function showcase_visit_redeem(p_hash text, p_session_hash text, p_hours int)
returns table (person_id text, workspace_id uuid, showcase_id text, expires_at timestamptz, made_by text)
language plpgsql security definer set search_path = public as $$
declare
  l showcase_visit_links;
  due timestamptz;
begin
  if p_hours is null or p_hours < 1 or p_hours > 12 then return; end if;
  select * into l from showcase_visit_links k where k.token_hash = p_hash and k.used_at is null and k.expires_at > now() for update;
  if not found then return; end if;
  update showcase_visit_links set used_at = now() where id = l.id;
  if showcase_visitable(l.person_id, l.showcase_id) is distinct from l.start_workspace then return; end if;
  due := now() + make_interval(hours => p_hours);
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at) values (p_session_hash, l.showcase_id, l.person_id, l.made_by, due);
  return query select l.person_id, l.start_workspace, l.showcase_id, due, l.made_by;
end $$;

-- 3. Who a session is: its one person and Showcase, while it is not over and not ended, and while that person is still a
-- visitable made-up person of that Showcase. No row otherwise.
create function showcase_visit_check(p_session_hash text)
returns table (person_id text, showcase_id text, expires_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.person_id, s.showcase_id, s.expires_at from showcase_visit_sessions s
   where s.secret_hash = p_session_hash and s.revoked_at is null and s.expires_at > now()
     and showcase_visitable(s.person_id, s.showcase_id) is not null
$$;

-- 4. Another person of the same Showcase: a new session for them, the old one ended. Only the Showcase the session already has.
create function showcase_visit_switch(p_session_hash text, p_new_hash text, p_to text, p_hours int)
returns table (person_id text, workspace_id uuid, expires_at timestamptz)
language plpgsql security definer set search_path = public as $$
declare
  s showcase_visit_sessions;
  ws uuid;
  due timestamptz;
begin
  if p_hours is null or p_hours < 1 or p_hours > 12 then return; end if;
  select * into s from showcase_visit_sessions k where k.secret_hash = p_session_hash and k.revoked_at is null and k.expires_at > now() for update;
  if not found or showcase_visitable(s.person_id, s.showcase_id) is null then return; end if;
  ws := showcase_visitable(p_to, s.showcase_id);
  if ws is null then return; end if;
  update showcase_visit_sessions set revoked_at = now() where id = s.id;
  -- Never longer than the session it was made from.
  due := least(now() + make_interval(hours => p_hours), s.expires_at);
  insert into showcase_visit_sessions (secret_hash, showcase_id, person_id, made_by, expires_at) values (p_new_hash, s.showcase_id, p_to, s.made_by, due);
  return query select p_to, ws, due;
end $$;

-- 5. Ends a session (Leave the Showcase). Nothing happens for one that is not known.
create function showcase_visit_end(p_session_hash text) returns void language sql security definer set search_path = public as $$
  update showcase_visit_sessions set revoked_at = now() where secret_hash = p_session_hash and revoked_at is null
$$;

-- 6. The people of the Showcase a session belongs to, for the switcher: made-up people only, with their Workspace's name. Nothing
-- of anyone outside that Showcase.
create function showcase_visit_people(p_session_hash text)
returns table (person_id text, person_name text, role text, workspace_id uuid, workspace_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, m.role, w.id, w.name
    from showcase_visit_sessions s
    join workspaces w on w.showcase_id = s.showcase_id
    join memberships m on m.workspace_id = w.id
    join profiles p on p.id = m.user_id and p.made_up_in = w.id
   where s.secret_hash = p_session_hash and s.revoked_at is null and s.expires_at > now()
     and showcase_visitable(p.id, s.showcase_id) = w.id
   order by w.showcase_slug, p.name
$$;

revoke execute on function showcase_visitable(text, text), showcase_visit_link_make(text, text, text, text, int, text), showcase_visit_redeem(text, text, int),
  showcase_visit_check(text), showcase_visit_switch(text, text, text, int), showcase_visit_end(text), showcase_visit_people(text) from public, anon, authenticated;
grant execute on function showcase_visitable(text, text), showcase_visit_link_make(text, text, text, text, int, text), showcase_visit_redeem(text, text, int),
  showcase_visit_check(text), showcase_visit_switch(text, text, text, int), showcase_visit_end(text), showcase_visit_people(text) to service_role;
