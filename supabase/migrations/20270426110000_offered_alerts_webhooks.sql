-- Personal Webhooks on an Alert on an Offered Metric (spec 0088 ticket 11, #2000; GLOSSARY: Alert, Offer, Personal Webhook).
--
-- Naming a Personal Webhook sends an offered number to an address Ziffr cannot see: "beyond members". So an offered Alert may name
-- one only while its Offer's beyond-members switch is ON, and only the person's OWN Webhooks of the target Workspace. The database
-- decides, in the guard and in the creation function, from the locked Offer row; the application cannot get one past it. Turning the
-- switch off later does not delete the Alert or its Webhook list: the send (webhook-send.ts) asks again and sends nothing.
-- Ticket 8's blanket refusal goes; the guard below replaces it.
alter table alerts drop constraint if exists alerts_offered_no_webhook;

-- Whether every Webhook named is a Personal Webhook of this person in this Workspace (an empty list is fine).
create function alert_webhooks_are_own(p_ws uuid, p_person text, p_ids uuid[]) returns boolean
language sql stable security definer set search_path = public as $$
  select (select count(*) from webhooks w where w.workspace_id = p_ws and w.owner_id = p_person and w.id = any(coalesce(p_ids, '{}'))) = cardinality(coalesce(p_ids, '{}'))
$$;
revoke execute on function alert_webhooks_are_own(uuid, text, uuid[]) from public, anon, authenticated;

create or replace function alerts_offered_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_beyond boolean;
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
    -- A new Webhook list needs the switch on and the person's own Webhooks. Taking Webhooks off (a new list that only holds some
    -- of the old ones) is always allowed, and any other change (a fire, a pause) leaves the list alone and so never asks.
    if new.source_workspace_id is not null and new.webhook_ids is distinct from old.webhook_ids and cardinality(new.webhook_ids) > 0
       and not (new.webhook_ids <@ old.webhook_ids) then
      if not alert_webhooks_are_own(new.workspace_id, new.person_id, new.webhook_ids) then
        raise exception 'A Personal Webhook of an Alert is its person''s own' using errcode = 'ZF495';
      end if;
      -- Locked, so a switch turned off at the same moment waits for this change (or is seen by it): never a Webhook with the switch off.
      v_beyond := null;
      select o.beyond_members into v_beyond from offers o where o.metric_id = new.metric_id and o.source_workspace_id = new.source_workspace_id
        and o.target_workspace_id = new.workspace_id and o.withdrawn_at is null for share of o;
      if v_beyond is not true then
        raise exception 'This Offer does not allow sending the Metric outside the Workspace members' using errcode = 'ZF496';
      end if;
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
  if cardinality(new.webhook_ids) > 0 then
    if not alert_webhooks_are_own(new.workspace_id, new.person_id, new.webhook_ids) then
      raise exception 'A Personal Webhook of an Alert is its person''s own' using errcode = 'ZF495';
    end if;
    v_beyond := null;
    select o.beyond_members into v_beyond from offers o where o.metric_id = new.metric_id and o.source_workspace_id = new.source_workspace_id
      and o.target_workspace_id = new.workspace_id and o.withdrawn_at is null for share of o;
    if v_beyond is not true then
      raise exception 'This Offer does not allow sending the Metric outside the Workspace members' using errcode = 'ZF496';
    end if;
  end if;
  return new;
end $$;

-- create_offered_alert with the person's Personal Webhooks: 'ok', or the first refusal as before, plus 'no_beyond' (Webhooks named
-- while the Offer's switch is off) and 'no_webhook' (one is not the person's own Webhook here). The switch is read from the
-- locked Offer row, never from the caller. Replaces the ticket 8 function (the core is its only caller).
drop function if exists create_offered_alert(bigint, uuid, text, bigint, text, text, text, boolean, int, int, int);
create function create_offered_alert(p_id bigint, p_ws uuid, p_person text, p_metric bigint, p_kind text, p_level text, p_delivery text, p_include boolean, p_per_person int, p_per_metric int, p_per_workspace int, p_webhooks uuid[] default '{}') returns text
language plpgsql security definer set search_path = public as $$
declare
  v_source uuid;
  v_beyond boolean;
begin
  perform pg_advisory_xact_lock(hashtext('alerts:' || p_ws::text));
  if not exists (select 1 from memberships where workspace_id = p_ws and user_id = p_person and role <> 'guest') then return 'not_a_member'; end if;
  select o.source_workspace_id, o.beyond_members into v_source, v_beyond from offers o
    join workspaces t on t.id = o.target_workspace_id
    join metrics m on m.id = o.metric_id and m.workspace_id = o.source_workspace_id and m.archived_at is null
    where o.metric_id = p_metric and o.target_workspace_id = p_ws and o.withdrawn_at is null and t.accepts_offers
    for share of o;
  if v_source is null then return 'no_offer'; end if;
  if cardinality(coalesce(p_webhooks, '{}')) > 0 then
    if not v_beyond then return 'no_beyond'; end if;
    if not alert_webhooks_are_own(p_ws, p_person, p_webhooks) then return 'no_webhook'; end if;
  end if;
  if (select count(*) from alerts where workspace_id = p_ws and person_id = p_person) >= p_per_person then return 'person_limit'; end if;
  if (select count(*) from alerts where workspace_id = p_ws and person_id = p_person and metric_id = p_metric) >= p_per_metric then return 'metric_limit'; end if;
  if (select count(*) from alerts where workspace_id = p_ws) >= p_per_workspace then return 'workspace_limit'; end if;
  insert into alerts (id, workspace_id, person_id, metric_id, kind, level, delivery, include_unapproved, source_workspace_id, webhook_ids)
    values (p_id, p_ws, p_person, p_metric, p_kind, p_level, p_delivery, p_include, v_source, coalesce(p_webhooks, '{}'));
  return 'ok';
end $$;
revoke execute on function create_offered_alert(bigint, uuid, text, bigint, text, text, text, boolean, int, int, int, uuid[]) from public, anon, authenticated;
grant execute on function create_offered_alert(bigint, uuid, text, bigint, text, text, text, boolean, int, int, int, uuid[]) to service_role;
