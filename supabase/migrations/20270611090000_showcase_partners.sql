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
-- this row says whose they are. Deleting a Partner deletes these records, not the Workspaces (the core tears those down first).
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

-- 2. The database id of a Showcase is the Partner's slug, a hyphen and the name, within the 40 characters of the mark.
create function showcase_namespaced_id() returns trigger language plpgsql set search_path = public as $$
declare
  prefix text;
begin
  if tg_op = 'UPDATE' and (new.partner_id is distinct from old.partner_id or new.name is distinct from old.name) then
    raise exception using errcode = 'ZF4S1', message = 'showcase_owner_is_fixed';
  end if;
  select slug into prefix from showcase_partners where id = new.partner_id;
  new.showcase_id := prefix || '-' || new.name;
  if char_length(new.showcase_id) > 40 then
    raise exception using errcode = 'ZF4S1', message = 'showcase_name_too_long';
  end if;
  return new;
end $$;
create trigger showcase_namespaced_id before insert or update on showcases for each row execute function showcase_namespaced_id();

-- 3. The staff Partner, made once. Self-hosted Installations carry it too and never use it (their one Partner is implicit).
insert into showcase_partners (slug, name, max_showcases) values ('ziffr', 'Ziffr', 100) on conflict (slug) do nothing;

-- 4. What erasing a person does with these (spec 0071).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_partner_people', 'person_id', 'erased', 'row'),
  ('showcase_partner_people', 'added_by', 'erased', 'value'),
  ('showcase_partners', 'created_by', 'erased', 'value'),
  ('showcases', 'created_by', 'erased', 'value');
