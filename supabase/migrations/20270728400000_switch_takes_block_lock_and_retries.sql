-- "Adding without asking" (spec 0114, ticket 7; #2983): two follow-ups to switch_add_without_asking. It takes the Organisation block lock
-- and the Owners lock before the Workspace row (so a block or demotion committed during the call is seen, and the recorded
-- org_auto_add_by is an Owner who stands), and answers 'retry' when a newer org_add line exists so the Audit Log never ends with an
-- older line on top. The "retry" is checked after the Owner checks, so nothing is revealed to a person who is not an Owner.
-- Only the one function changes; its grants are kept by create or replace, repeated here to be sure.

-- Switches on or off for the Owner `p_person`. Returns 'changed', 'unchanged' (already as asked), 'not_owner' (not an Owner of the
-- Workspace now, or blocked: the locks make this the answer at the moment of the change, a block or demotion in flight included) or 'unavailable' (another Organisation, a
-- practice, trial or closed Workspace) or 'retry' (an owed line came without its event, or a newer line exists). p_settle_event is the owed "off" line.
create or replace function switch_add_without_asking(p_workspace uuid, p_org uuid, p_person text, p_on boolean, p_settle_event jsonb, p_event jsonb)
returns text language plpgsql security definer set search_path = public as $$
declare w workspaces%rowtype; v_kind text := case when p_on then 'org_add.on' else 'org_add.off' end; v_first bigint;
begin
  -- The same locks, in the same order, as the block operations and keep_an_owner (migration 20270728200000): the Organisation's block
  -- lock, then the Workspace's Owners lock, then the row. A block or demotion committed before we get here is seen below.
  perform pg_advisory_xact_lock(hashtext('organisation_block:' || p_org::text));
  perform pg_advisory_xact_lock(hashtext('owners:' || p_workspace::text));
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
  -- Ids are reserved before the lock: when a newer line is already in this Workspace's Audit Log, ours would read older than it (an
  -- "off" could end up newest while the switch is on). The core then tries once more with fresh ids.
  v_first := least((p_event->>'id')::bigint, case when w.org_auto_add_audit_due then (p_settle_event->>'id')::bigint end);
  if exists (select 1 from audit_events a where a.workspace_id = p_workspace and a.kind like 'org\_add.%' and a.id > v_first) then return 'retry'; end if;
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
