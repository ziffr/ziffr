-- An Organisation Block outlives the blocked person's account (spec 0114). Deleting an account stamps the block with a keyed hash of
-- the sign-in address (never the address; the key stays in the application) and the name the person had, which the Organisation Admins
-- see. An account that later proves the same address takes the block over, so every check that reads organisation_blocks applies to it.
-- Both values go when the block is lifted or the Organisation is deleted (the row goes).
alter table organisation_blocks
  add column address_hash text check (char_length(address_hash) <= 128),
  add column former_name text check (char_length(former_name) <= 200);

-- Kept through an erasure on purpose: it is what makes the block hold (spec 0114).
insert into person_references (table_name, column_name, treatment, erasing) values ('organisation_blocks', 'address_hash', 'kept', null);

create index on organisation_blocks (address_hash) where address_hash is not null;

-- Called before an account is erased. The first name stays: a later account's name is never shown to the Organisation Admins.
create function remember_organisation_blocks(p_person text, p_address_hash text) returns void
language sql volatile security definer set search_path = public as $$
  update organisation_blocks b set
    address_hash = p_address_hash,
    former_name = coalesce(b.former_name, left((select p.name from profiles p where p.id = p_person), 200), 'Someone')
  where b.person_id = p_person
$$;

-- Moves the remembered blocks of an address to the person who has proven it. Only from a person who is gone (no profile, or erased),
-- so a living account is never unblocked by another. An Organisation Admin, and an Installation Admin in the implicit Organisation,
-- cannot be blocked (block_organisation_person), so theirs stays where it is.
create function apply_remembered_organisation_blocks(p_person text, p_address_hashes text[]) returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  r record;
begin
  for r in
    select b.organisation_id, b.person_id from organisation_blocks b
    where b.address_hash = any(p_address_hashes) and b.person_id <> p_person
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
      update organisation_blocks set person_id = p_person, address_hash = null, last_asked_at = null
      where organisation_id = r.organisation_id and person_id = r.person_id;
    end if;
  end loop;
end $$;

revoke execute on function remember_organisation_blocks(text, text) from public, anon, authenticated;
revoke execute on function apply_remembered_organisation_blocks(text, text[]) from public, anon, authenticated;
grant execute on function remember_organisation_blocks(text, text) to service_role;
grant execute on function apply_remembered_organisation_blocks(text, text[]) to service_role;
