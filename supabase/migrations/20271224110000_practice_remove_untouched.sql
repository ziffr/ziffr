-- A Practice Workspace made while the demo was empty (spec 0063) is replaced at its person's next sign-in, and only if
-- nobody put anything into it. The check and the deletion are one transaction with the Workspace's row locked: a row that
-- points to the Workspace cannot be added in between, because its foreign key waits for that lock.

-- Whether the Workspace holds nothing but what making it writes. It reads every table that can point to a Workspace
-- (foreign keys and `workspace_id` columns), so a table added later counts as a person's content until it is listed here.
create function practice_workspace_untouched(p_workspace uuid, p_person text, p_name text)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  c record;
  found_one boolean;
begin
  if p_workspace = 'd3e00000-0000-4000-8000-000000000001' then return false; end if;
  perform 1 from workspaces where id = p_workspace and practice_for = p_person and importing_at is null and name = p_name;
  if not found then return false; end if;
  -- Written by making it: the person as its only member, the Everyone Group and the starting Theme, never saved since.
  if exists (select 1 from memberships where workspace_id = p_workspace and not (user_id = p_person and role = 'owner')) then return false; end if;
  if exists (select 1 from groups where workspace_id = p_workspace and not everyone) then return false; end if;
  if (select count(*) > 1 or coalesce(bool_or(not is_default or updated_at <> created_at or pack_install_id is not null), false)
      from themes where workspace_id = p_workspace) then return false; end if;
  for c in
    select t, col from (
      select r.relname::text as t, a.attname::text as col
        from pg_constraint k
        join pg_class r on r.oid = k.conrelid
        join pg_namespace n on n.oid = r.relnamespace and n.nspname = 'public'
        join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
        where k.contype = 'f' and k.confrelid = 'public.workspaces'::regclass and array_length(k.conkey, 1) = 1
      union
      select i.table_name::text, i.column_name::text
        from information_schema.columns i
        join information_schema.tables b using (table_schema, table_name)
        where i.table_schema = 'public' and b.table_type = 'BASE TABLE' and i.column_name = 'workspace_id' and i.data_type = 'uuid'
    ) every
    -- Checked above, or written by the server itself: the key, billing, the Setup Guide's marks and the Heads-up scan.
    where t not in ('memberships', 'groups', 'themes', 'workspace_keys', 'workspace_billing', 'setup_guides', 'setup_guide_people', 'heads_up_scans')
    -- A filled one is told apart by the first look.
    order by t <> 'metrics', t, col
  loop
    execute format('select exists (select 1 from public.%I where %I = $1)', c.t, c.col) into found_one using p_workspace;
    if found_one then return false; end if;
  end loop;
  return true;
end $$;

-- Deletes the person's Practice Workspace if it is untouched, records that in the Installation's audit and clears the
-- mark that one was offered, so the sign-in that called makes the new one. False when anything is in it: nothing changes.
create function remove_untouched_practice_workspace(p_workspace uuid, p_person text, p_name text)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where id = p_workspace and practice_for = p_person for update;
  if not found then return false; end if;
  perform 1 from themes where workspace_id = p_workspace for update;
  if not practice_workspace_untouched(p_workspace, p_person, p_name) then return false; end if;
  if not delete_practice_workspace(p_workspace, p_person) then raise exception 'The Practice Workspace could not be deleted.'; end if;
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    select p_person, left(coalesce((select nullif(btrim(name), '') from profiles where id = p_person), 'Someone'), 120),
      'practice_workspace.removed', p_workspace::text;
  update profiles set practice_offered_at = null where id = p_person;
  return true;
end $$;
alter function remove_untouched_practice_workspace(uuid, text, text) set statement_timeout = '4min' set lock_timeout = '5s';

revoke execute on function practice_workspace_untouched(uuid, text, text) from public, anon, authenticated;
revoke execute on function remove_untouched_practice_workspace(uuid, text, text) from public, anon, authenticated;
grant execute on function practice_workspace_untouched(uuid, text, text) to service_role;
grant execute on function remove_untouched_practice_workspace(uuid, text, text) to service_role;
