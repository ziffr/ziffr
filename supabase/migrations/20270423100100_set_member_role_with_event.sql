-- A role change from or to Guest and its Audit Log event in ONE transaction (spec 0088 ticket 6, D5; GLOSSARY: Guest, Audit Log).
--
-- Why a function: the kept offered numbers of a copy are given by the role a person had then, which the Audit Log's
-- member.role_changed events say. A Guest change with no event (a crash between two statements) would read as the old
-- role, so the change and its event must stand or fall together. Compensating in the application cannot do that.
--
-- Sealing stays in the application: the core prepares the whole event row exactly as it writes any event (id reserved,
-- object name and details sealed with the Workspace Key) and passes it in p_event; this function only checks and writes.
-- It writes only over the role the core checked (p_from): when that changed meanwhile it answers false and writes nothing,
-- not even the event. Every other refusal (the last Owner, a Guest owning a Metric) is raised by the memberships triggers
-- as before, and rolls the event back with it. Who may change a role is checked by the core before this runs.
-- Called by the core with the service role only.
create function set_member_role(p_workspace uuid, p_person text, p_from text, p_to text, p_event jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_event is null or p_event->>'kind' <> 'member.role_changed' or (p_event->>'workspace_id')::uuid is distinct from p_workspace
     or p_event->>'object_type' is distinct from 'person' or p_event->>'object_id' is distinct from p_person then
    -- The event must name the person whose role changes, or roleAt would fall back to that person's current role.
    raise exception 'Not a role change event';
  end if;
  update memberships set role = p_to where workspace_id = p_workspace and user_id = p_person and role = p_from;
  if not found then return false; end if;
  insert into audit_events (id, workspace_id, actor_id, actor_name, access_key_id, kind, object_type, object_id, object_name, details)
  overriding system value
  values ((p_event->>'id')::bigint, p_workspace, p_event->>'actor_id', p_event->>'actor_name', (p_event->>'access_key_id')::bigint,
    'member.role_changed', 'person', p_person, p_event->>'object_name', p_event->'details');
  return true;
end $$;
revoke all on function set_member_role(uuid, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function set_member_role(uuid, text, text, text, jsonb) to service_role;
