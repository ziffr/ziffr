-- An Organisation Block outlives the blocked person's account (spec 0114). Deleting an account adds to the block keyed hashes of
-- what a later sign-in can prove again, the addresses and the provider's id of the account (never either of them; the key stays in the
-- application), and the name the person had, which the Organisation Admins see. An account that later matches one holds the block
-- too, so every check that reads organisation_blocks applies to it. One block is all rows with its block_id: one per account that
-- holds it. Hashes and name go when the block is lifted or the Organisation is deleted (the rows go).
alter table organisation_blocks
  -- An id of the block itself, the only one an Admin is given for a deleted account.
  add column block_id uuid not null default gen_random_uuid(),
  add column taken_over boolean not null default false,
  -- Whether the current holder of the row was remembered, which its deletion needs; the hashes alone do not say.
  add column stamped boolean not null default false,
  -- Null until an account of the block is deleted; empty when nothing of it could be matched again. Never emptied.
  add column match_hashes text[] check (cardinality(match_hashes) <= 200),
  add column former_name text check (char_length(former_name) <= 200);
create index on organisation_blocks (organisation_id, block_id);

-- Hashes, not a person's id: erasing keeps them on purpose (it is what makes the block hold, spec 0114).
insert into person_references (table_name, column_name, treatment, erasing) values ('organisation_blocks', 'match_hashes', 'not_a_person', null);

-- The key they are hashed with: one row, random, sealed by the application under the Installation's secrets key.
create table organisation_block_key (
  id int primary key default 1 check (id = 1),
  stored text not null check (char_length(stored) <= 500)
);
alter table organisation_block_key enable row level security;
revoke all on table organisation_block_key from public, anon, authenticated;
insert into demo_closed_tables (table_name, reason) values
  ('organisation_block_key', 'A secret of the Installation, never of the demo.')
on conflict (table_name) do nothing;

-- No account is deleted or erased while a block of theirs is not stamped, whichever code does it.
create function keep_organisation_blocks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from organisation_blocks b where b.person_id = old.id and not b.stamped) then
    raise exception 'organisation_block_unremembered';
  end if;
  return case tg_op when 'DELETE' then old else new end;
end $$;
create trigger keep_organisation_blocks before delete on profiles
  for each row when (old.auth_user_id is not null and old.erased_at is null)
  execute function keep_organisation_blocks();
create trigger keep_organisation_blocks_on_erase before update of erased_at on profiles
  for each row when (old.auth_user_id is not null and old.erased_at is null and new.erased_at is not null)
  execute function keep_organisation_blocks();

create index on organisation_blocks using gin (match_hashes);

-- Called before an account is erased. The hashes go on every row of the block. The first name stays: a later account's name is
-- never shown to the Organisation Admins.
create function remember_organisation_blocks(p_person text, p_hashes text[]) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  r record;
begin
  for r in select distinct b.organisation_id from organisation_blocks b where b.person_id = p_person order by 1 loop
    perform pg_advisory_xact_lock(hashtext('organisation_block:' || r.organisation_id::text));
  end loop;
  update organisation_blocks b set
    -- Added to, never replaced: a deletion that is tried again may find less.
    match_hashes = (coalesce(b.match_hashes, '{}')
      || array(select distinct h from unnest(p_hashes) h where h <> all (coalesce(b.match_hashes, '{}'))))[1:200],
    former_name = coalesce(b.former_name, left((select p.name from profiles p where p.id = p_person), 200), 'Someone'),
    stamped = b.stamped or b.person_id = p_person
  where (b.organisation_id, b.block_id) in (select o.organisation_id, o.block_id from organisation_blocks o where o.person_id = p_person);
end $$;

-- Gives the person who signed in the remembered blocks that match. A row of a person who is gone (no profile, or erased) moves to
-- them; where the holder is living and the block was taken over, they get a row of their own, so no living account is unblocked by
-- another's sign-in. An Organisation Admin, and an Installation Admin in the implicit Organisation, cannot be blocked
-- (block_organisation_person).
create function apply_remembered_organisation_blocks(p_person text, p_hashes text[]) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  r record;
  b organisation_blocks%rowtype;
  gone boolean;
  own boolean;
begin
  for r in
    select x.organisation_id, x.person_id from organisation_blocks x
    where x.match_hashes && p_hashes and x.person_id <> p_person
      -- Nothing to do where the holder is living and this person is already blocked, or it is still the first holder's own block.
      and (not exists (select 1 from profiles p where p.id = x.person_id and p.erased_at is null)
        or (x.taken_over and not exists (select 1 from organisation_blocks o where o.organisation_id = x.organisation_id and o.person_id = p_person)))
    order by x.organisation_id, x.person_id
  loop
    perform pg_advisory_xact_lock(hashtext('organisation_block:' || r.organisation_id::text));
    -- Read again under the lock: it may have been lifted or moved meanwhile.
    select * into b from organisation_blocks x where x.organisation_id = r.organisation_id and x.person_id = r.person_id;
    continue when not found;
    continue when exists (select 1 from organisation_admins a where a.organisation_id = r.organisation_id and a.person_id = p_person);
    continue when exists (select 1 from organisations o where o.id = r.organisation_id and o.implicit)
      and exists (select 1 from installation_admins i where i.person_id = p_person);
    gone := not exists (select 1 from profiles p where p.id = r.person_id and p.erased_at is null);
    own := exists (select 1 from organisation_blocks x where x.organisation_id = r.organisation_id and x.person_id = p_person);
    if own and gone then
      update organisation_blocks x set match_hashes = (coalesce(x.match_hashes, '{}')
          || array(select h from unnest(b.match_hashes) h where h <> all (coalesce(x.match_hashes, '{}'))))[1:200]
      where x.organisation_id = r.organisation_id and x.person_id = p_person;
      delete from organisation_blocks where organisation_id = r.organisation_id and person_id = r.person_id;
    elsif not own and gone then
      update organisation_blocks set person_id = p_person, taken_over = true, stamped = false, last_asked_at = null
      where organisation_id = r.organisation_id and person_id = r.person_id;
    elsif not own and b.taken_over then
      insert into organisation_blocks (organisation_id, person_id, blocked_by, note, created_at, block_id, taken_over, match_hashes, former_name)
      values (b.organisation_id, p_person, b.blocked_by, b.note, b.created_at, b.block_id, true, b.match_hashes, b.former_name);
    end if;
  end loop;
end $$;

-- lift_organisation_block for a whole block, named by its id: every account that holds it, in one step under the same lock, so a
-- takeover at the same moment cannot keep it. Answers who was lifted; refused with nothing changed when there is no room.
create function lift_organisation_block_entry(p_org uuid, p_block uuid, p_people_limit int, p_guest_limit int) returns text[]
language plpgsql volatile security definer set search_path = public as $$
declare
  people_before int; guests_before int; people_after int; guests_after int; gone text[];
begin
  perform pg_advisory_xact_lock(hashtext('organisation_block:' || p_org::text));
  people_before := organisation_people_count(p_org);
  guests_before := organisation_guest_count(p_org);
  with lifted as (delete from organisation_blocks where organisation_id = p_org and block_id = p_block returning person_id)
  select coalesce(array_agg(person_id), '{}') into gone from lifted;
  if cardinality(gone) = 0 then return gone; end if;
  people_after := organisation_people_count(p_org);
  guests_after := organisation_guest_count(p_org);
  if p_people_limit is not null and people_after > p_people_limit and people_after > people_before then
    raise exception 'no_room_people';
  end if;
  if p_guest_limit is not null and guests_after > p_guest_limit and guests_after > guests_before then
    raise exception 'no_room_guests';
  end if;
  return gone;
end $$;

revoke execute on function remember_organisation_blocks(text, text[]) from public, anon, authenticated;
revoke execute on function apply_remembered_organisation_blocks(text, text[]) from public, anon, authenticated;
revoke execute on function lift_organisation_block_entry(uuid, uuid, int, int) from public, anon, authenticated;
grant execute on function remember_organisation_blocks(text, text[]) to service_role;
grant execute on function apply_remembered_organisation_blocks(text, text[]) to service_role;
grant execute on function lift_organisation_block_entry(uuid, uuid, int, int) to service_role;
