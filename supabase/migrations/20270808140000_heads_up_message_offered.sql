-- A Heads-up message may name an Offered Metric (spec 0041, spec 0100, issue #2525): besides Metrics of the Workspace, one
-- that a live Offer brings to it. Asked when the message is made (and when it is moved to other Metrics), not on a later
-- change of its status: a message still waiting when an Offer ends must be markable as not sent. Who may hear it is checked
-- by the core, when it is made and again as it leaves (internal/delivery-send.ts).
create or replace function deliveries_heads_up_same_workspace() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new.workspace_id is not distinct from old.workspace_id and new.heads_up_metric_a is not distinct from old.heads_up_metric_a
       and new.heads_up_metric_b is not distinct from old.heads_up_metric_b then
      return new;
    end if;
  end if;
  if exists (
    select 1 from unnest(array[new.heads_up_metric_a, new.heads_up_metric_b]) as m(id)
    where m.id is not null
      and not exists (select 1 from metrics where metrics.id = m.id and metrics.workspace_id = new.workspace_id)
      and not exists (select 1 from offers o join workspaces t on t.id = o.target_workspace_id
                      where o.metric_id = m.id and o.target_workspace_id = new.workspace_id and o.withdrawn_at is null and t.accepts_offers)
  ) then
    raise exception 'A Heads-up message must name Metrics of its own Workspace or offered to it' using errcode = '23514';
  end if;
  return new;
end $$;
