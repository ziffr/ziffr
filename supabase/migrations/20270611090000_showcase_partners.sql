-- Showcase Partners (spec 0101, ticket 3, #2491; GLOSSARY: Showcase Partner, Showcase Admin, Showcase Builder): who owns a
-- Showcase. A Partner owns Showcases and nothing else; its people are Showcase Admins and Showcase Builders; each Showcase
-- record carries the Partner and the id the database sees, `<partner slug>-<name>`, so two Partners may both have a "fund".
-- Add-only. None of the three tables has a workspace_id, so neither the demo guard nor the Showcase tables list decides on them,
-- and no demo row is touched (ziffr.demo_seed is not set). Read and written only by the core through the service role: Row
-- Level Security is on with no policy and every grant is revoked from the browser's roles, as for `offers`.

create table showcase_partners (
  id uuid primary key default gen_random_uuid(),
  -- At most 12 letters and digits, no hyphen: the first hyphen of a Showcase's id ends the Partner's part.
  slug text not null unique check (slug ~ '^[a-z][a-z0-9]{0,11}$'),
  name text not null check (char_length(name) between 1 and 120),
  status text not null default 'active' check (status in ('active', 'suspended')),
  -- Showcases at once; the other quotas of spec 0101 decision 23 come with the tickets that count them.
  max_showcases integer not null default 10 check (max_showcases between 0 and 1000),
  created_by text references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table showcase_partners enable row level security;

-- One person may be both Admin and Builder: one row per role.
create table showcase_partner_people (
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  person_id text not null references profiles (id) on delete cascade,
  role text not null check (role in ('admin', 'builder')),
  added_by text references profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (partner_id, person_id, role)
);
create index showcase_partner_people_person on showcase_partner_people (person_id);
alter table showcase_partner_people enable row level security;

-- A Showcase's record. The Workspaces and the Organisation of a Showcase are marked with `showcase_id` (20270608090000);
-- this row says whose they are. A Partner can be deleted only when none of these records and nothing marked with its slug is left (trigger below).
create table showcases (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  name text not null check (name ~ '^[a-z][a-z0-9-]{0,38}$'),
  -- The id the database sees; set by the trigger below from the Partner's slug and the name, never typed.
  showcase_id text not null unique check (showcase_id ~ '^[a-z][a-z0-9-]{0,39}$'),
  bundle_digest text check (bundle_digest ~ '^[0-9a-f]{64}$'),
  state text not null default 'new' check (state in ('new', 'building', 'ready', 'failed', 'needs_attention', 'incomplete')),
  expires_at timestamptz not null default now() + interval '60 days',
  build_day date,
  runner_version integer,
  created_by text references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (partner_id, name),
  check (expires_at <= created_at + interval '180 days')
);
alter table showcases enable row level security;

revoke all on showcase_partners, showcase_partner_people, showcases from public, anon, authenticated;

-- 1. A Partner's slug never changes (the ids of its Showcases are made from it).
create function showcase_partner_slug_fixed() returns trigger language plpgsql set search_path = public as $$
begin
  if new.slug is distinct from old.slug then
    raise exception using errcode = 'ZF4S1', message = 'showcase_partner_slug_is_fixed';
  end if;
  return new;
end $$;
create trigger showcase_partner_slug_fixed before update on showcase_partners for each row execute function showcase_partner_slug_fixed();

-- 2. The database id of a Showcase is the Partner's slug, a hyphen and the name, within the 40 characters of the mark. On insert
-- the Partner row is locked, so the quota is counted and the row added under one lock (two at once cannot both take the last place),
-- and an id already carried by a Workspace, an Organisation or a visit (made by the command line of spec 0098, or left behind by a
-- Showcase not yet torn down) is refused: a record never takes over what another made.
create function showcase_namespaced_id() returns trigger language plpgsql set search_path = public as $$
declare
  prefix text;
  cap integer;
begin
  if tg_op = 'UPDATE' and (new.partner_id is distinct from old.partner_id or new.name is distinct from old.name) then
    raise exception using errcode = 'ZF4S1', message = 'showcase_owner_is_fixed';
  end if;
  select slug, max_showcases into prefix, cap from showcase_partners where id = new.partner_id for update;
  new.showcase_id := prefix || '-' || new.name;
  if char_length(new.showcase_id) > 40 then
    raise exception using errcode = 'ZF4S1', message = 'showcase_name_too_long';
  end if;
  if tg_op = 'INSERT' then
    if (select count(*) from showcases where partner_id = new.partner_id) >= cap then
      raise exception using errcode = 'ZF4S1', message = 'showcase_quota';
    end if;
    if exists (select 1 from workspaces where showcase_id = new.showcase_id)
      or exists (select 1 from organisations where showcase_id = new.showcase_id)
      or exists (select 1 from showcase_visit_links where showcase_id = new.showcase_id)
      or exists (select 1 from showcase_visit_sessions where showcase_id = new.showcase_id) then
      raise exception using errcode = 'ZF4S1', message = 'showcase_id_in_use';
    end if;
  end if;
  return new;
end $$;
create trigger showcase_namespaced_id before insert or update on showcases for each row execute function showcase_namespaced_id();

-- 2b. A Showcase's record goes only when nothing marked with its id is left: the name is not free for another record before teardown.
create function showcase_record_deletable() returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from workspaces where showcase_id = old.showcase_id)
    or exists (select 1 from organisations where showcase_id = old.showcase_id) then
    raise exception using errcode = 'ZF4S1', message = 'showcase_not_torn_down';
  end if;
  return old;
end $$;
create trigger showcase_record_deletable before delete on showcases for each row execute function showcase_record_deletable();

-- 2c. A Partner's slug is never used twice, even after the Partner is gone (ids made from it would otherwise be inherited), and a
-- Partner goes only when it has no Showcase record and nothing marked with its slug is left. 'own' is the implicit Partner, made again freely.
create table showcase_partner_slugs_used (slug text primary key);
alter table showcase_partner_slugs_used enable row level security;
revoke all on showcase_partner_slugs_used from public, anon, authenticated;
insert into showcase_partner_slugs_used (slug) select slug from showcase_partners on conflict do nothing;
create function showcase_partner_slug_reserved() returns trigger language plpgsql set search_path = public as $$
begin
  if new.slug <> 'own' and exists (select 1 from showcase_partner_slugs_used where slug = new.slug)
     and not exists (select 1 from showcase_partners where slug = new.slug) then
    raise exception using errcode = 'ZF4S1', message = 'showcase_partner_slug_reserved';
  end if;
  insert into showcase_partner_slugs_used (slug) values (new.slug) on conflict do nothing;
  return new;
end $$;
create trigger showcase_partner_slug_reserved before insert on showcase_partners for each row execute function showcase_partner_slug_reserved();

create function showcase_partner_deletable() returns trigger language plpgsql set search_path = public as $$
declare
  pre text := old.slug || '-';
begin
  if exists (select 1 from showcases where partner_id = old.id)
    or exists (select 1 from workspaces where left(showcase_id, length(pre)) = pre)
    or exists (select 1 from organisations where left(showcase_id, length(pre)) = pre)
    or exists (select 1 from showcase_visit_links where left(showcase_id, length(pre)) = pre)
    or exists (select 1 from showcase_visit_sessions where left(showcase_id, length(pre)) = pre) then
    raise exception using errcode = 'ZF4S1', message = 'showcase_partner_not_empty';
  end if;
  return old;
end $$;
create trigger showcase_partner_deletable before delete on showcase_partners for each row execute function showcase_partner_deletable();

-- 2d. Taking an Admin role away: the last Admin is counted and the row deleted under one lock on the Partner, so two Admins
-- removing each other at once cannot leave none. Returns whether a row went.
create function showcase_partner_person_remove(p_partner uuid, p_person text, p_role text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  gone integer;
begin
  perform 1 from showcase_partners where id = p_partner for update;
  if p_role = 'admin' and exists (select 1 from showcase_partner_people where partner_id = p_partner and person_id = p_person and role = 'admin')
     and (select count(*) from showcase_partner_people where partner_id = p_partner and role = 'admin') <= 1 then
    raise exception using errcode = 'ZF4S1', message = 'showcase_last_admin';
  end if;
  delete from showcase_partner_people where partner_id = p_partner and person_id = p_person and role = p_role;
  get diagnostics gone = row_count;
  return gone > 0;
end $$;
revoke all on function showcase_partner_person_remove(uuid, text, text) from public, anon, authenticated;
grant execute on function showcase_partner_person_remove(uuid, text, text) to service_role;

-- 3. The staff Partner, made once. Self-hosted Installations carry it too and never use it (their one Partner is implicit).
insert into showcase_partners (slug, name, max_showcases) values ('ziffr', 'Ziffr', 100) on conflict (slug) do nothing;

-- 4. What erasing a person does with these (spec 0071).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_partner_people', 'person_id', 'erased', 'row'),
  ('showcase_partner_people', 'added_by', 'erased', 'value'),
  ('showcase_partners', 'created_by', 'erased', 'value'),
  ('showcases', 'created_by', 'erased', 'value');
