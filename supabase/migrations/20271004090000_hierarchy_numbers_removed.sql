-- Removing a number from a Hierarchy (GLOSSARY: Hierarchy Number; spec 0131, ticket #3501). The row stays, marked: its
-- cells are Archived Metrics and keep their values, and deleting the row would delete them. A removed number no longer
-- counts against the ten a Hierarchy takes.
alter table hierarchy_numbers add column removed_at timestamptz;

create or replace function hierarchy_numbers_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from hierarchies where id = new.hierarchy_id and workspace_id = new.workspace_id for update;
  if not found then raise exception 'No such Hierarchy' using errcode = 'ZF4H4'; end if;
  if (select count(*) from hierarchy_numbers where hierarchy_id = new.hierarchy_id and removed_at is null) >= 10 then
    raise exception 'A Hierarchy takes at most 10 numbers' using errcode = 'ZF4H5';
  end if;
  return new;
end $$;
