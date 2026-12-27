-- One Unlock Number per kit for all Workspaces of one installed Kit Solution (GLOSSARY: Unlock Number, Kit Solution).
-- Replaces the body of kit_unlock_for only; its grants stay. Additive.
create or replace function kit_unlock_for(p_workspace uuid, p_kit text, p_number text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  found_id uuid;
  solution bigint;
begin
  select s.id into solution from solution_workspaces w join solution_installs s on s.id = w.solution_id
   where w.workspace_id = p_workspace and s.pack_id = p_kit and s.state = 'installed';
  -- One at a time per installed solution, or per Workspace outside one.
  perform pg_advisory_xact_lock(hashtext('ziffr-kit-unlock:' || coalesce(solution::text, p_workspace::text)));
  select unlock_id into found_id from kit_unlock_workspaces where workspace_id = p_workspace and kit_id = p_kit;
  if found_id is null and solution is not null then
    select u.unlock_id into found_id from kit_unlock_workspaces u join solution_workspaces w on w.workspace_id = u.workspace_id
     where w.solution_id = solution and u.kit_id = p_kit limit 1;
  end if;
  if found_id is null then
    insert into kit_unlocks (number, kit_id) values (p_number, p_kit) returning id into found_id;
  end if;
  insert into kit_unlock_workspaces (workspace_id, kit_id, unlock_id)
    select p_workspace, p_kit, found_id
    union select w.workspace_id, p_kit, found_id from solution_workspaces w where w.solution_id = solution
    on conflict (workspace_id, kit_id) do nothing;
  return found_id;
end $$;
