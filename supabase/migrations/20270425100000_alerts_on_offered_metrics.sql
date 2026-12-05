-- Alerts on an Offered Metric (spec 0088 ticket 8, #1997; GLOSSARY: Alert, Offer, Offered Metric).
--
-- The Alert lives in the TARGET Workspace's alerts table (workspace_id = the target, person_id = a member of the target) and
-- names the Metric by its id in the source (metric_id, which cascades away with the Metric); `source_workspace_id` says the
-- Metric is the source's, offered. No second table. Rows of this kind are made only by create_offered_alert below, and the
-- trigger refuses, in the database, any row that names a source Workspace without a live Offer of exactly that Metric to
-- exactly that target: the application cannot get one past it, and a normal own Alert (source null) is untouched.
alter table alerts add column source_workspace_id uuid references workspaces(id) on delete cascade;

-- Offered Alerts never carry a Personal Webhook in this ticket: sending an offered number to a Webhook needs the Offer's
-- beyond-members switch and comes with ticket 11. Refused here too, so no path can add one.
alter table alerts add constraint alerts_offered_no_webhook check (source_workspace_id is null or cardinality(webhook_ids) = 0);

-- A fifth reason Ziffr itself holds an Alert back: the Offer it watches ended or is no longer served. Never cleared again.
alter table alerts drop constraint alerts_paused_check;
alter table alerts add constraint alerts_paused_check check (paused in ('no_access', 'archived', 'no_target', 'no_workflow', 'offer_ended'));

create function alerts_offered_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    -- What an offered Alert names never changes, and an ended one is final: a new Offer never revives it.
    if new.source_workspace_id is distinct from old.source_workspace_id or new.metric_id is distinct from old.metric_id
       or new.workspace_id is distinct from old.workspace_id then
      if old.source_workspace_id is not null or new.source_workspace_id is not null then
        raise exception 'An Alert on an Offered Metric is never moved' using errcode = 'ZF494';
      end if;
    end if;
    if old.source_workspace_id is not null and old.paused = 'offer_ended' and new.paused is distinct from 'offer_ended' then
      raise exception 'An Alert whose Offer ended stays stopped' using errcode = 'ZF494';
    end if;
    return new;
  end if;
  if new.source_workspace_id is null then return new; end if;
  if new.paused is not null then
    raise exception 'An Alert on an Offered Metric starts running' using errcode = 'ZF494';
  end if;
  if not exists (
    select 1 from offers o join workspaces t on t.id = o.target_workspace_id
    where o.metric_id = new.metric_id and o.source_workspace_id = new.source_workspace_id
      and o.target_workspace_id = new.workspace_id and o.withdrawn_at is null and t.accepts_offers
  ) then
    raise exception 'No live Offer of this Metric to this Workspace' using errcode = 'ZF493';
  end if;
  return new;
end $$;
revoke execute on function alerts_offered_guard() from public, anon, authenticated;
create trigger alerts_offered_guard before insert or update on alerts
  for each row execute function alerts_offered_guard();

-- Makes one Alert on an Offered Metric for a member of the target, within the same limits as create_alert and under the same
-- lock. 'ok', or the first refusal: 'not_a_member' (no membership, or a Guest), 'no_offer' (no live Offer of this Metric to
-- this Workspace, the target does not accept, the Metric is archived or no longer the source's), 'person_limit',
-- 'metric_limit' or 'workspace_limit'. The source Workspace is taken from the locked Offer row, never from the caller.
-- Who may see the Offer (a member who cannot see it is refused) is checked by the core first (offered-metrics.ts).
create function create_offered_alert(p_id bigint, p_ws uuid, p_person text, p_metric bigint, p_kind text, p_level text, p_delivery text, p_include boolean, p_per_person int, p_per_metric int, p_per_workspace int) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_source uuid;
begin
  perform pg_advisory_xact_lock(hashtext('alerts:' || p_ws::text));
  if not exists (select 1 from memberships where workspace_id = p_ws and user_id = p_person and role <> 'guest') then return 'not_a_member'; end if;
  select o.source_workspace_id into v_source from offers o
    join workspaces t on t.id = o.target_workspace_id
    join metrics m on m.id = o.metric_id and m.workspace_id = o.source_workspace_id and m.archived_at is null
    where o.metric_id = p_metric and o.target_workspace_id = p_ws and o.withdrawn_at is null and t.accepts_offers
    for share of o;
  if v_source is null then return 'no_offer'; end if;
  if (select count(*) from alerts where workspace_id = p_ws and person_id = p_person) >= p_per_person then return 'person_limit'; end if;
  if (select count(*) from alerts where workspace_id = p_ws and person_id = p_person and metric_id = p_metric) >= p_per_metric then return 'metric_limit'; end if;
  if (select count(*) from alerts where workspace_id = p_ws) >= p_per_workspace then return 'workspace_limit'; end if;
  insert into alerts (id, workspace_id, person_id, metric_id, kind, level, delivery, include_unapproved, source_workspace_id)
    values (p_id, p_ws, p_person, p_metric, p_kind, p_level, p_delivery, p_include, v_source);
  return 'ok';
end $$;
revoke execute on function create_offered_alert(bigint, uuid, text, bigint, text, text, text, boolean, int, int, int) from public, anon, authenticated;
grant execute on function create_offered_alert(bigint, uuid, text, bigint, text, text, text, boolean, int, int, int) to service_role;
