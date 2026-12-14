-- "Adding without asking" (spec 0114, ticket 7; #2976): the switch, the Audit Log lines and the Organisation Log line in ONE transaction,
-- under a row lock on the Workspace, so a system switch-off owed to the Audit Log is written exactly once and always before the next
-- "on" line, however many Owners act at once. The core prepares the sealed Audit Log rows (the Workspace Key stays in the core) and
-- calls these with the service role only; nothing here touches demo rows (the core refuses the demo before it gets here).

-- Switches on or off for the Owner `p_person`. Returns 'changed', 'unchanged' (already as asked), 'not_owner' (not an Owner of the
-- Workspace now, or blocked: the lock makes this the answer at the moment of the change) or 'unavailable' (another Organisation, a
-- practice, trial or closed Workspace) or 'retry' (an owed line came without its event). p_settle_event is the owed "off" line.
create function switch_add_without_asking(p_workspace uuid, p_org uuid, p_person text, p_on boolean, p_settle_event jsonb, p_event jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare w workspaces%rowtype; v_kind text := case when p_on then 'org_add.on' else 'org_add.off' end;
begin
  select * into w from workspaces where id = p_workspace for update;
  if not found or w.organisation_id is distinct from p_org or w.practice_for is not null or w.trial_ends_at is not null or w.closed_because is not null then
    return 'unavailable';
  end if;
  if not exists (select 1 from memberships m where m.workspace_id = p_workspace and m.user_id = p_person and m.role = 'owner')
     or person_blocked_in(p_person, p_workspace) then return 'not_owner'; end if;
  if p_event is null or p_event->>'kind' is distinct from v_kind or (p_event->>'workspace_id')::uuid is distinct from p_workspace
     or p_event->>'actor_id' is distinct from p_person then
    raise exception 'Not the event of this change';
  end if;
  -- An earlier system switch-off still owes its line: it goes first, once, whoever gets here first.
  if w.org_auto_add_audit_due then
    if p_settle_event is null or p_settle_event->>'kind' <> 'org_add.off' or (p_settle_event->>'workspace_id')::uuid is distinct from p_workspace
       or p_settle_event->>'actor_id' is not null then return 'retry'; end if;
    insert into audit_events (id, workspace_id, actor_id, actor_name, access_key_id, kind, object_type, object_id, object_name, details)
    overriding system value
    values ((p_settle_event->>'id')::bigint, p_workspace, null, p_settle_event->>'actor_name', null, 'org_add.off', 'workspace', p_workspace::text,
            p_settle_event->>'object_name', p_settle_event->'details');
    update workspaces set org_auto_add_audit_due = false where id = p_workspace;
  end if;
  if w.org_auto_add is not distinct from p_on then return 'unchanged'; end if;
  update workspaces set org_auto_add = p_on, org_auto_add_by = case when p_on then p_person else null end where id = p_workspace;
  insert into audit_events (id, workspace_id, actor_id, actor_name, access_key_id, kind, object_type, object_id, object_name, details)
  overriding system value
  values ((p_event->>'id')::bigint, p_workspace, p_person, p_event->>'actor_name', (p_event->>'access_key_id')::bigint, v_kind, 'workspace', p_workspace::text,
          p_event->>'object_name', p_event->'details');
  insert into organisation_log (organisation_id, kind, actor_id, workspace_id)
    values (p_org, case when p_on then 'Adding without asking on' else 'Adding without asking off' end, p_person, p_workspace);
  return 'changed';
end $$;
revoke execute on function switch_add_without_asking(uuid, uuid, text, boolean, jsonb, jsonb) from public, anon, authenticated;
grant execute on function switch_add_without_asking(uuid, uuid, text, boolean, jsonb, jsonb) to service_role;

-- Writes the owed "off" line alone (the switch was cleared by the system and nobody is switching it on now), once: false when no line
-- is owed any more because another caller wrote it first.
create function settle_add_without_asking_line(p_workspace uuid, p_event jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_due boolean;
begin
  select org_auto_add_audit_due into v_due from workspaces where id = p_workspace for update;
  if v_due is distinct from true then return false; end if;
  if p_event is null or p_event->>'kind' <> 'org_add.off' or (p_event->>'workspace_id')::uuid is distinct from p_workspace or p_event->>'actor_id' is not null then
    raise exception 'Not the owed event';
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
