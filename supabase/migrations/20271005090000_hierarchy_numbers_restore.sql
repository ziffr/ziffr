-- Bringing back a removed number of a Hierarchy (GLOSSARY: Hierarchy Number; spec 0131, ticket #3501). `removed_cells`
-- names the cells the removal archived, so that only those come back. A number that is brought back counts against the
-- ten a Hierarchy takes again, so the cap is asked once more.
alter table hierarchy_numbers add column removed_cells bigint[] not null default '{}';

create trigger hierarchy_numbers_cap_restore before update of removed_at on hierarchy_numbers
  for each row when (old.removed_at is not null and new.removed_at is null) execute function hierarchy_numbers_cap();
