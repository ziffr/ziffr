-- Favourite Starter Kits (GLOSSARY: Favourite Starter Kit; spec 0140): the Starter Kits a person marked, by the Pack's
-- id, per person and not per Workspace (the list is the person's, wherever they work). A row only says "this person
-- marked this id"; it grants nothing and names no Workspace. Service role only: row level security stays on with no
-- policies. The demo's people are shared by every visitor, so the core refuses them.
create table kit_favourites (
  person_id text not null references profiles(id) on delete cascade,
  kit_id text not null check (length(kit_id) <= 100 and kit_id ~ '^[a-z0-9][a-z0-9-]{0,38}/[a-z0-9][a-z0-9-]{0,59}$'),
  created_at timestamptz not null default now(),
  primary key (person_id, kit_id)
);
alter table kit_favourites enable row level security;
insert into demo_closed_tables (table_name, reason) values
  ('kit_favourites', 'A person''s own marked Starter Kits; the demo''s people are shared by every visitor.');

-- At most 200 per person, also when two are marked at once (the core checks first, with words of its own).
create or replace function kit_favourites_max() returns trigger
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('kit_favourites:' || new.person_id));
  if (select count(*) from kit_favourites f where f.person_id = new.person_id) >= 200 then
    raise exception using errcode = 'ZF543', message = 'At most 200 favourite Starter Kits';
  end if;
  return new;
end;
$$;
create trigger kit_favourites_max before insert on kit_favourites
  for each row execute function kit_favourites_max();

-- A person's favourites are theirs alone and go with them (personal data, erasure).
insert into person_references (table_name, column_name, treatment, erasing) values ('kit_favourites', 'person_id', 'erased', 'row');
