-- When Hold what goes out was last switched (issue #3710): a confirmation for ending the hold is bound to it, so a token
-- works for one switch only.
alter table workspaces add column hold_switched_at timestamptz;

create function public.stamp_hold_switch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.hold_switched_at := clock_timestamp();
  return new;
end;
$$;

create trigger workspaces_hold_stamp before update of hold_sending on workspaces
  for each row when (old.hold_sending is distinct from new.hold_sending)
  execute function public.stamp_hold_switch();
