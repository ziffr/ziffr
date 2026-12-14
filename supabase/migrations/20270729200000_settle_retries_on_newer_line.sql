-- "Adding without asking" (spec 0114, ticket 7): the follow-up to #2983. The system's owed "off" line has the check the switch already
-- has (20270728400000): its id is reserved before the lock, so when a newer org_add line is there (a switch on and another switch-off
-- in between) it writes nothing and answers false; the flag stays and the core writes it again with a fresh id.

create or replace function settle_add_without_asking_line(p_workspace uuid, p_event jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_due boolean;
begin
  select org_auto_add_audit_due into v_due from workspaces where id = p_workspace for update;
  if v_due is distinct from true then return false; end if;
  if p_event is null or p_event->>'kind' <> 'org_add.off' or (p_event->>'workspace_id')::uuid is distinct from p_workspace or p_event->>'actor_id' is not null then
    raise exception 'Not the owed event';
  end if;
  if exists (select 1 from audit_events a where a.workspace_id = p_workspace and a.kind like 'org\_add.%' and a.id > (p_event->>'id')::bigint) then
    return false;
  end if;
  insert into audit_events (id, workspace_id, actor_id, actor_name, access_key_id, kind, object_type, object_id, object_name, details)
  overriding system value
  values ((p_event->>'id')::bigint, p_workspace, null, p_event->>'actor_name', null, 'org_add.off', 'workspace', p_workspace::text,
          p_event->>'object_name', p_event->'details');
  update workspaces set org_auto_add_audit_due = false where id = p_workspace;
  return true;
end $$;
revoke execute on function settle_add_without_asking_line(uuid, jsonb) from public, anon, authenticated;
grant execute on function settle_add_without_asking_line(uuid, jsonb) to service_role;
