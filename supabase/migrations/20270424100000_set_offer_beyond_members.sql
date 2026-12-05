-- The beyond-members switch of an Offer and its Audit Log entries in ONE transaction (spec 0088 ticket 7, #1996; GLOSSARY: Offer,
-- Offered Metric, Audit Log).
--
-- Why a function: the switch decides whether an offered number may leave the target's own members (View Links, Guests, Decks
-- shared by link, Access Keys). It must never change without its record in the source's log, and never be recorded without
-- having changed. The application prepares and seals both event rows exactly as it writes any event (as for set_member_role);
-- this function only checks and writes: it requires the events to name this Offer's Metric and target Workspace and writes those literals from the locked row, never copied from the passed JSON. The row is locked first, so two people switching at once cannot interleave.
--
-- Writes only a LIVE Offer of the given source Workspace, and only when the value really changes: otherwise it answers false and
-- writes nothing, not even the events. A withdrawn Offer never changes (final). Who may switch is checked by the core before this
-- runs. Called by the core with the service role only.
create function set_offer_beyond_members(p_offer uuid, p_source uuid, p_on boolean, p_source_event jsonb, p_target_event jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_target uuid;
  v_now boolean;
  v_metric bigint;
begin
  if p_on is null then raise exception 'Switch the Offer on or off'; end if;
  select target_workspace_id, beyond_members, metric_id into v_target, v_now, v_metric from offers
    where id = p_offer and source_workspace_id = p_source and withdrawn_at is null for update;
  if not found or v_now = p_on then return false; end if;
  if p_source_event is null or p_source_event->>'kind' <> 'offer.beyond_changed' or (p_source_event->>'workspace_id')::uuid is distinct from p_source
     or p_source_event->>'object_type' is distinct from 'metric' or p_source_event->>'object_id' is distinct from v_metric::text
     or p_target_event is null or p_target_event->>'kind' <> 'offer.received_beyond_changed' or (p_target_event->>'workspace_id')::uuid is distinct from v_target
     or p_target_event->>'object_type' is distinct from 'workspace' or p_target_event->>'object_id' is distinct from v_target::text then
    raise exception 'Not the events of this Offer';
  end if;
  update offers set beyond_members = p_on where id = p_offer;
  insert into audit_events (id, workspace_id, actor_id, actor_name, access_key_id, kind, object_type, object_id, object_name, details)
  overriding system value
  values ((p_source_event->>'id')::bigint, p_source, p_source_event->>'actor_id', p_source_event->>'actor_name', null,
    'offer.beyond_changed', 'metric', v_metric::text, p_source_event->>'object_name', p_source_event->'details');
  insert into audit_events (id, workspace_id, actor_id, actor_name, access_key_id, kind, object_type, object_id, object_name, details)
  overriding system value
  values ((p_target_event->>'id')::bigint, v_target, null, p_target_event->>'actor_name', null,
    'offer.received_beyond_changed', 'workspace', v_target::text, p_target_event->>'object_name', p_target_event->'details');
  return true;
end $$;
revoke all on function set_offer_beyond_members(uuid, uuid, boolean, jsonb, jsonb) from public, anon, authenticated;
grant execute on function set_offer_beyond_members(uuid, uuid, boolean, jsonb, jsonb) to service_role;
