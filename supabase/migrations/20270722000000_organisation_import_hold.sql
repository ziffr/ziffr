-- Organisation import: two fixes before anything calls it (#2879; GLOSSARY: Organisation, Workspace Import).
-- 1. A held group. An Organisation import keeps every Workspace it makes hidden until the last step, so a process that dies
--    midway leaves the Organisation and hidden Workspaces with no running job to sweep. The import now writes ONE row of
--    `workspace_imports` for the whole import (`held_group` true, status `done` so it never counts as the person's running
--    import), keeps its `updated_at` as a heartbeat while it works, and marks each Workspace job with `import_group`. The stale
--    sweep undoes every Workspace of a group whose heartbeat stopped, and the Organisation when `made_organisation`.
-- 2. `create_first_organisation`: makes an Organisation with its first Admin only for a person who has none to join, under a
--    per-person lock, so two confirms at once make one.
-- 3. A claim marker and three one-step functions so a stalled live import and the sweep exclude each other: the sweep claims the
--    group (`claimed_at`) under a row lock BEFORE it destroys any key, the final open of all Workspaces refuses a claimed group
--    and opens all or none, and a half-made Workspace's keys are destroyed only while it is still importing, in the same lock.
-- No new table (the existing guard on workspace_imports covers the demo). Add-only. Down path (by hand): drop the functions, the index and the columns.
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

alter table workspace_imports add column if not exists claimed_at timestamptz;

-- The sweep's claim: true only for a group whose heartbeat is older than p_before and that nobody claimed since then. Locks the row.
create or replace function claim_import_group(p_group uuid, p_before timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
declare g workspace_imports;
begin
  select * into g from workspace_imports where id = p_group and held_group for update;
  if not found or g.updated_at >= p_before or (g.claimed_at is not null and g.claimed_at >= p_before) then
    return false;
  end if;
  update workspace_imports set claimed_at = now() where id = p_group;
  return true;
end $$;

-- The import's final step: opens every Workspace of the group or none, and returns how many it opened (0 = refused: the group is gone
-- or claimed by the sweep, or a Workspace is no longer importing or not in the list).
create or replace function open_import_group(p_group uuid, p_workspaces uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare g workspace_imports; n integer;
begin
  select * into g from workspace_imports where id = p_group and held_group for update;
  if not found or g.claimed_at is not null or coalesce(array_length(p_workspaces, 1), 0) = 0 then
    return 0;
  end if;
  if exists (select 1 from workspace_imports j where j.import_group = p_group and j.workspace_id is not null and j.workspace_id <> all (p_workspaces)) then
    return 0;
  end if;
  perform 1 from workspaces where id = any (p_workspaces) for update;
  select count(*) into n from workspaces where id = any (p_workspaces) and importing_at is not null;
  if n <> array_length(p_workspaces, 1) then
    return 0;
  end if;
  update workspaces set importing_at = null where id = any (p_workspaces);
  return n;
end $$;

-- Takes back a half-made Workspace: under its row lock, only while it is still importing, destroys its keys and deletes it.
create or replace function undo_import_workspace(p_workspace uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare importing timestamptz;
begin
  select importing_at into importing from workspaces where id = p_workspace for update;
  if not found or importing is null then
    return false;
  end if;
  perform destroy_workspace_keys(p_workspace);
  delete from workspaces where id = p_workspace and importing_at is not null;
  return true;
end $$;

revoke execute on function claim_import_group(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function open_import_group(uuid, uuid[]) from public, anon, authenticated;
revoke execute on function undo_import_workspace(uuid) from public, anon, authenticated;
grant execute on function claim_import_group(uuid, timestamptz) to service_role;
grant execute on function open_import_group(uuid, uuid[]) to service_role;
grant execute on function undo_import_workspace(uuid) to service_role;
