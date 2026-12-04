-- Fixes for the Offers table (review of spec 0088 ticket 1), as a second migration because the first one is applied.
-- A withdrawn Offer never comes back and never changes; created_by may only be emptied (erasing a person), never
-- pointed at someone else.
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
    and (new.withdrawn_at is distinct from old.withdrawn_at or new.beyond_members is distinct from old.beyond_members) then
    raise exception 'A withdrawn Offer does not change' using errcode = 'ZF492';
  end if;
  if new.created_by is not null and new.created_by is distinct from old.created_by then
    raise exception 'An Offer keeps the person who made it, or none' using errcode = 'ZF492';
  end if;
  return new;
end $$;
