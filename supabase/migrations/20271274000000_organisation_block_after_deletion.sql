-- An Organisation Block outlives the blocked person's account (spec 0114). Deleting an account stamps the block with keyed hashes of
-- what a later sign-in can prove again, the address and the provider's id of the account (never either of them; the key stays in the
-- application), and the name the person had, which the Organisation Admins see. An account that later matches one takes the block over, so every check that reads organisation_blocks applies to it.
-- Both values go when the block is lifted or the Organisation is deleted (the row goes).
alter table organisation_blocks
  -- An id of the block itself, the only one an Admin is given for a deleted account; it stays when the block is taken over.
  add column block_id uuid not null default gen_random_uuid() unique,
  add column taken_over boolean not null default false,
  -- Null until the account is deleted; empty when nothing of it could be matched again.
  add column match_hashes text[] check (cardinality(match_hashes) <= 20),
  add column former_name text check (char_length(former_name) <= 200);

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

-- No account is deleted while a block of theirs is not stamped, whichever code deletes it. An erased account was stamped before.
create function keep_organisation_blocks() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from organisation_blocks b where b.person_id = old.id and b.match_hashes is null) then
    raise exception 'organisation_block_unremembered';
  end if;
  return old;
end $$;
create trigger keep_organisation_blocks before delete on profiles
  for each row when (old.auth_user_id is not null and old.erased_at is null)
  execute function keep_organisation_blocks();

create index on organisation_blocks using gin (match_hashes);

-- Called before an account is erased. The first name stays: a later account's name is never shown to the Organisation Admins.
create function remember_organisation_blocks(p_person text, p_hashes text[]) returns void
language sql volatile security definer set search_path = public as $$
  update organisation_blocks b set
    -- Added to, never replaced: a deletion that is tried again may find less.
    match_hashes = array(select distinct h from unnest(coalesce(b.match_hashes, '{}') || p_hashes) h limit 20),
    former_name = coalesce(b.former_name, left((select p.name from profiles p where p.id = p_person), 200), 'Someone')
  where b.person_id = p_person
$$;

-- Moves the remembered blocks that match to the person who signed in. Only from a person who is gone (no profile, or erased),
-- so a living account is never unblocked by another. An Organisation Admin, and an Installation Admin in the implicit Organisation,
-- cannot be blocked (block_organisation_person), so theirs stays where it is.
create function apply_remembered_organisation_blocks(p_person text, p_hashes text[]) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  r record;
begin
  for r in
    select b.organisation_id, b.person_id from organisation_blocks b
    where b.match_hashes && p_hashes and b.person_id <> p_person
      and not exists (select 1 from profiles p where p.id = b.person_id and p.erased_at is null)
    order by b.organisation_id
  loop
    perform pg_advisory_xact_lock(hashtext('organisation_block:' || r.organisation_id::text));
    continue when exists (select 1 from organisation_admins a where a.organisation_id = r.organisation_id and a.person_id = p_person);
    continue when exists (select 1 from organisations o where o.id = r.organisation_id and o.implicit)
      and exists (select 1 from installation_admins i where i.person_id = p_person);
    if exists (select 1 from organisation_blocks b where b.organisation_id = r.organisation_id and b.person_id = p_person) then
      delete from organisation_blocks where organisation_id = r.organisation_id and person_id = r.person_id;
    else
      update organisation_blocks set person_id = p_person, taken_over = true, match_hashes = null, last_asked_at = null
      where organisation_id = r.organisation_id and person_id = r.person_id;
    end if;
  end loop;
end $$;

revoke execute on function remember_organisation_blocks(text, text[]) from public, anon, authenticated;
revoke execute on function apply_remembered_organisation_blocks(text, text[]) from public, anon, authenticated;
grant execute on function remember_organisation_blocks(text, text[]) to service_role;
grant execute on function apply_remembered_organisation_blocks(text, text[]) to service_role;
