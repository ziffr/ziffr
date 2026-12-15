-- A person may mute a Heads-up about an Offered Metric like any other (spec 0100, issue #2525): besides a Metric of the
-- Workspace, a mute may name one that a live Offer brings to it. Who may see it is checked by the core (muteMetric).
create or replace function heads_up_mutes_same_workspace() returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from metrics where id = new.metric_id and workspace_id = new.workspace_id)
     and not exists (select 1 from offers where metric_id = new.metric_id and target_workspace_id = new.workspace_id and withdrawn_at is null) then
    raise exception 'A mute must name a Metric of its own Workspace or one offered to it' using errcode = '23514';
  end if;
  return new;
end $$;
