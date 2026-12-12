-- Organisation import: two fixes before anything calls it (#2879; GLOSSARY: Organisation, Workspace Import).
-- 1. A held group. An Organisation import keeps every Workspace it makes hidden until the last step, so a process that dies
--    midway leaves the Organisation and hidden Workspaces with no running job to sweep. The import now writes ONE row of
--    `workspace_imports` for the whole import (`held_group` true, status `done` so it never counts as the person's running
--    import), keeps its `updated_at` as a heartbeat while it works, and marks each Workspace job with `import_group`. The stale
--    sweep undoes every Workspace of a group whose heartbeat stopped, and the Organisation when `made_organisation`.
-- 2. `create_first_organisation`: makes an Organisation with its first Admin only for a person who has none to join, under a
--    per-person lock, so two confirms at once make one.
-- No new table (the existing guard on workspace_imports covers the demo). Add-only. Down path (by hand): drop the function, the index and the three columns.
alter table workspace_imports add column if not exists held_group boolean not null default false;
alter table workspace_imports add column if not exists import_group uuid;
alter table workspace_imports add column if not exists organisation_id uuid;
alter table workspace_imports add column if not exists made_organisation boolean not null default false;
create index if not exists workspace_imports_held_group on workspace_imports (updated_at) where held_group;
create index if not exists workspace_imports_import_group on workspace_imports (import_group) where import_group is not null;

create or replace function create_first_organisation(p_person text, p_name text, p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('create_first_organisation:' || p_person, 0));
  if organisation_to_join(p_person) is not null then
    return null;
  end if;
  insert into organisations (id, name) values (p_id, p_name);
  insert into organisation_admins (organisation_id, person_id) values (p_id, p_person);
  return p_id;
end $$;
revoke execute on function create_first_organisation(text, text, uuid) from public, anon, authenticated;
grant execute on function create_first_organisation(text, text, uuid) to service_role;
