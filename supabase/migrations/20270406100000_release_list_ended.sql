-- Erasing an Owner no longer deletes their Release Lists (spec 0081, owner decision 2026-12-03; GLOSSARY: Release List).
-- The numbers are the Workspace's, so the lists and their Releases stay. The person's id on the list is emptied like every
-- person column, and the list is marked ended: it publishes no more and tells nobody. Recipients keep the Releases they
-- were given and see that the list has ended. A Workspace that is deleted still takes its lists with it (the foreign key).
-- Another Owner of the Workspace may still read an ended list and withdraw a Release (the core, ee/release-lists).
alter table release_lists alter column owner_id drop not null;
alter table release_lists add column ended_at timestamptz;

-- The marking happens in the database, where the erasure empties owner_id, so no path can leave a list without an Owner
-- and still running. An ended list is never made live again: its owner_id stays empty and ended_at stays set.
create function release_lists_end_without_owner() returns trigger language plpgsql as $$
begin
  if new.owner_id is null and old.owner_id is not null then
    new.ended_at := coalesce(old.ended_at, now());
  end if;
  if old.ended_at is not null and (new.ended_at is null or new.owner_id is not null) then
    raise exception 'An ended list stays ended.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function release_lists_end_without_owner() from public, anon, authenticated;
create trigger release_lists_end_without_owner before update on release_lists for each row execute function release_lists_end_without_owner();

-- 'erased' now empties the column instead of deleting the list (was 'row').
update person_references set erasing = 'value' where table_name = 'release_lists' and column_name = 'owner_id';
