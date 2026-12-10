-- The "Allow use in calculated Metrics" switch of an Offer (spec 0104 ticket 1, #2466; GLOSSARY: Offer, Offered Metric, Audit Log).
--
-- Whether the target may keep a copy of the offered numbers inside a calculation. OFF by default, always: an Offer is made without it.
-- No demo row is touched (the column takes its default on existing rows, and the demo has no Offers), so ziffr.demo_seed is not set.
--
-- Why a function: the switch must never change without its record in the source's Audit Log, and never be recorded without having
-- changed. The application prepares and seals the event row as for set_offer_beyond_members; this function only checks and writes:
-- it requires the event to name this Offer's Metric and Workspace and writes those literals from the locked row. The row is locked
-- first. Only a LIVE Offer of the given source changes, and only when the value really changes (otherwise false, nothing written).
-- Who may switch is checked by the core before this runs. Called with the service role only.
alter table offers add column allow_calculations boolean not null default false;

-- A withdrawn Offer never changes (as for beyond_members); the new column joins that rule.
create or replace function offers_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.id is distinct from old.id
    or new.source_workspace_id is distinct from old.source_workspace_id
    or new.target_workspace_id is distinct from old.target_workspace_id
    or new.metric_id is distinct from old.metric_id
    or new.created_at is distinct from old.created_at then
    raise exception 'An Offer is never moved to another Metric or Workspace' using errcode = 'ZF492';
  end if;
  if old.withdrawn_at is not null
    and (new.withdrawn_at is distinct from old.withdrawn_at or new.beyond_members is distinct from old.beyond_members
      or new.allow_calculations is distinct from old.allow_calculations) then
    raise exception 'A withdrawn Offer does not change' using errcode = 'ZF492';
  end if;
  if new.created_by is not null and new.created_by is distinct from old.created_by then
    raise exception 'An Offer keeps the person who made it, or none' using errcode = 'ZF492';
  end if;
  return new;
end $$;

create function set_offer_allow_calculations(p_offer uuid, p_source uuid, p_on boolean, p_source_event jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_now boolean;
  v_metric bigint;
begin
  if p_on is null then raise exception 'Switch the Offer on or off'; end if;
  select allow_calculations, metric_id into v_now, v_metric from offers
    where id = p_offer and source_workspace_id = p_source and withdrawn_at is null for update;
  if not found or v_now = p_on then return false; end if;
  if p_source_event is null or p_source_event->>'kind' <> 'offer.calculations_changed' or (p_source_event->>'workspace_id')::uuid is distinct from p_source
     or p_source_event->>'object_type' is distinct from 'metric' or p_source_event->>'object_id' is distinct from v_metric::text then
    raise exception 'Not the event of this Offer';
  end if;
  update offers set allow_calculations = p_on where id = p_offer;
  insert into audit_events (id, workspace_id, actor_id, actor_name, access_key_id, kind, object_type, object_id, object_name, details)
  overriding system value
  values ((p_source_event->>'id')::bigint, p_source, p_source_event->>'actor_id', p_source_event->>'actor_name', null,
    'offer.calculations_changed', 'metric', v_metric::text, p_source_event->>'object_name', p_source_event->'details');
  return true;
end $$;
revoke all on function set_offer_allow_calculations(uuid, uuid, boolean, jsonb) from public, anon, authenticated;
grant execute on function set_offer_allow_calculations(uuid, uuid, boolean, jsonb) to service_role;
