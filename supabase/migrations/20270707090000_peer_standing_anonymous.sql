-- Peer standing, Part B ticket 7 (spec 0097; GLOSSARY: Peer standing, Offer, Offered Metric, Audit Log): the switch on an Offer, "May count
-- in the fund's anonymous view", and the published view of the fund. NOTHING here reads a number: the reduced result is ticket 8.
--
-- Two consents, both off by default (spec 0097 Part B, rule 1): the company's switch on each Offer, and the fund Owner's publishing of a
-- view to one company. A view stores only WHICH Metrics are the peers and its own settings, never a value, a rank or a count.
--
-- Why the rules are in the database as well as in the core: a view carries the question "where do I stand?" across a Workspace boundary
-- and the answer is made of other companies' numbers, so the floor (5 peers, each from its own company) and the consent (a live Offer to
-- the fund with the switch on, for the company's own Metric and for every peer) must hold whichever code writes the row. The functions
-- lock the Offers they check, so a company switching off at the very moment of publishing cannot be missed.
--
-- Audit Log, in both Workspaces, written with the change in one transaction (as for set_offer_beyond_members). The company's entries
-- name the fund Workspace and never a peer, a count or a minimum: the company must not learn the size of the group from its own log.
-- No demo row is touched, so ziffr.demo_seed is not set.

alter table offers add column anonymous_standing boolean not null default false;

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
      or new.allow_calculations is distinct from old.allow_calculations or new.anonymous_standing is distinct from old.anonymous_standing) then
    raise exception 'A withdrawn Offer does not change' using errcode = 'ZF492';
  end if;
  if new.created_by is not null and new.created_by is distinct from old.created_by then
    raise exception 'An Offer keeps the person who made it, or none' using errcode = 'ZF492';
  end if;
  return new;
end $$;

-- The one way a prepared Audit Log row is written here: it must name the object the function itself locked, never what was passed.
create function write_sealed_event(p_event jsonb, p_workspace uuid, p_kind text, p_object_type text, p_object_id text, p_with_actor boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_event is null or p_event->>'kind' is distinct from p_kind or (p_event->>'workspace_id')::uuid is distinct from p_workspace
     or p_event->>'object_type' is distinct from p_object_type or p_event->>'object_id' is distinct from p_object_id then
    raise exception 'Not the event of this change';
  end if;
  insert into audit_events (id, workspace_id, actor_id, actor_name, access_key_id, kind, object_type, object_id, object_name, details)
  overriding system value
  values ((p_event->>'id')::bigint, p_workspace, case when p_with_actor then p_event->>'actor_id' end, p_event->>'actor_name', null,
    p_kind, p_object_type, p_object_id, p_event->>'object_name', p_event->'details');
end $$;
revoke all on function write_sealed_event(jsonb, uuid, text, text, text, boolean) from public, anon, authenticated;

-- The switch of one Offer. The source's entry names the Metric, the target's names the target Workspace (as beyond_members does).
create function set_offer_anonymous_standing(p_offer uuid, p_source uuid, p_on boolean, p_source_event jsonb, p_target_event jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_target uuid;
  v_now boolean;
  v_metric bigint;
begin
  if p_on is null then raise exception 'Switch the Offer on or off'; end if;
  select target_workspace_id, anonymous_standing, metric_id into v_target, v_now, v_metric from offers
    where id = p_offer and source_workspace_id = p_source and withdrawn_at is null for update;
  if not found or v_now = p_on then return false; end if;
  update offers set anonymous_standing = p_on where id = p_offer;
  perform write_sealed_event(p_source_event, p_source, 'offer.anonymous_changed', 'metric', v_metric::text, true);
  perform write_sealed_event(p_target_event, v_target, 'offer.received_anonymous_changed', 'workspace', v_target::text, false);
  return true;
end $$;
revoke all on function set_offer_anonymous_standing(uuid, uuid, boolean, jsonb, jsonb) from public, anon, authenticated;
grant execute on function set_offer_anonymous_standing(uuid, uuid, boolean, jsonb, jsonb) to service_role;

-- The published views: one live view per fund, company and company Metric.
create table peer_standing_views (
  id uuid primary key default gen_random_uuid(),
  fund_workspace_id uuid not null references workspaces(id) on delete cascade,
  company_workspace_id uuid not null references workspaces(id) on delete cascade,
  -- The company's own Metric: it must be one of the peers (rule 1). It is the company's, so deleting it removes the view.
  company_metric_id integer not null references metrics(id) on delete cascade,
  -- The peers: a JSON list of Metric ids. The table checks only the list's size (5 to 50). That each id is an Offer to the fund with the
  -- switch on, from a company of its own, and that the ids are distinct, is checked only in publish_peer_standing_view, at publish time;
  -- the stored list is not kept safe afterwards (an Offer can end, a switch go off). A reader must re-check every peer at every read.
  peers jsonb not null,
  -- The fewest contributing peers the fund wants shown: never under 5 (rule 2), never more than the peers.
  min_peers integer not null,
  -- A day inside the period shown; empty means the newest period.
  period_on date,
  created_by text references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  check (fund_workspace_id <> company_workspace_id),
  check (jsonb_typeof(peers) = 'array' and jsonb_array_length(peers) between 5 and 50),
  check (min_peers between 5 and 50 and min_peers <= jsonb_array_length(peers))
);
create unique index peer_standing_views_one_live on peer_standing_views (fund_workspace_id, company_workspace_id, company_metric_id) where withdrawn_at is null;
create index on peer_standing_views (company_workspace_id);
alter table peer_standing_views enable row level security;
revoke all on table peer_standing_views from public, anon, authenticated;

insert into demo_closed_tables (table_name, reason) values
  ('peer_standing_views', 'The demo is never in an Organisation with another Workspace, so it has no Offer and no anonymous view to publish (spec 0097, spec 0088).')
on conflict (table_name) do nothing;

insert into person_references (table_name, column_name, treatment, erasing) values
  ('peer_standing_views', 'created_by', 'erased', 'value')
on conflict (table_name, column_name) do nothing;

-- A withdrawn view never comes back and nothing but the withdrawal changes it.
create function peer_standing_views_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.id is distinct from old.id or new.fund_workspace_id is distinct from old.fund_workspace_id
    or new.company_workspace_id is distinct from old.company_workspace_id or new.company_metric_id is distinct from old.company_metric_id
    or new.peers is distinct from old.peers or new.min_peers is distinct from old.min_peers or new.period_on is distinct from old.period_on
    or new.created_at is distinct from old.created_at or (new.created_by is not null and new.created_by is distinct from old.created_by) then
    raise exception 'A published view does not change; withdraw it and publish a new one' using errcode = 'ZF499';
  end if;
  if old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at then
    raise exception 'A withdrawn view does not change' using errcode = 'ZF499';
  end if;
  return new;
end $$;
create trigger peer_standing_views_fixed before update on peer_standing_views for each row execute function peer_standing_views_fixed();

-- Publishes a view. The Offers it rests on are locked and judged here: the company's Offer (live, to the fund, switch on, for the company's
-- Metric) and every peer's (live, to the fund, switch on, a Metric not archived), each peer from a company of its own, at least p_min of
-- them. Answers the new id; raises 'Too few' (ZF499) below the floor so the fund's Owner can be told why, and nobody else.
create function publish_peer_standing_view(p_fund uuid, p_company uuid, p_company_metric integer, p_peers jsonb, p_min integer, p_on date, p_by text, p_fund_event jsonb, p_company_event jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_ids integer[];
  v_live integer;
  v_sources integer;
  v_company_ok boolean;
  v_id uuid;
begin
  if p_min is null or p_min < 5 or p_min > 50 or jsonb_typeof(p_peers) is distinct from 'array' then raise exception 'Not a view' using errcode = 'ZF499'; end if;
  select array_agg(distinct v::integer) into v_ids from jsonb_array_elements_text(p_peers) v;
  if v_ids is null or array_length(v_ids, 1) <> jsonb_array_length(p_peers) or not (p_company_metric = any (v_ids)) then raise exception 'Not a view' using errcode = 'ZF499'; end if;
  -- Lock every Offer the view rests on, in one order, so a switch-off at this moment waits and is seen.
  perform 1 from offers o where o.target_workspace_id = p_fund and o.metric_id = any (v_ids) and o.withdrawn_at is null order by o.id for update;
  select count(*), count(distinct o.source_workspace_id), bool_or(o.source_workspace_id = p_company and o.metric_id = p_company_metric)
    into v_live, v_sources, v_company_ok
    from offers o join metrics m on m.id = o.metric_id
    where o.target_workspace_id = p_fund and o.metric_id = any (v_ids) and o.withdrawn_at is null and o.anonymous_standing and m.archived_at is null;
  if v_live <> array_length(v_ids, 1) or v_sources <> v_live or v_company_ok is not true then raise exception 'Not a view' using errcode = 'ZF499'; end if;
  if v_live < p_min then raise exception 'Too few' using errcode = 'ZF499'; end if;
  insert into peer_standing_views (fund_workspace_id, company_workspace_id, company_metric_id, peers, min_peers, period_on, created_by)
    values (p_fund, p_company, p_company_metric, to_jsonb(v_ids), p_min, p_on, p_by) returning id into v_id;
  perform write_sealed_event(p_fund_event, p_fund, 'peer_standing.published', 'workspace', p_company::text, true);
  perform write_sealed_event(p_company_event, p_company, 'peer_standing.received_published', 'workspace', p_company::text, false);
  return v_id;
end $$;
revoke all on function publish_peer_standing_view(uuid, uuid, integer, jsonb, integer, date, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function publish_peer_standing_view(uuid, uuid, integer, jsonb, integer, date, text, jsonb, jsonb) to service_role;

-- Withdraws a live view of the fund. False when there is none (or it was withdrawn already): nothing is written then.
create function withdraw_peer_standing_view(p_view uuid, p_fund uuid, p_fund_event jsonb, p_company_event jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_company uuid;
begin
  select company_workspace_id into v_company from peer_standing_views where id = p_view and fund_workspace_id = p_fund and withdrawn_at is null for update;
  if not found then return false; end if;
  update peer_standing_views set withdrawn_at = now() where id = p_view;
  perform write_sealed_event(p_fund_event, p_fund, 'peer_standing.withdrawn', 'workspace', v_company::text, true);
  perform write_sealed_event(p_company_event, v_company, 'peer_standing.received_withdrawn', 'workspace', v_company::text, false);
  return true;
end $$;
revoke all on function withdraw_peer_standing_view(uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function withdraw_peer_standing_view(uuid, uuid, jsonb, jsonb) to service_role;
