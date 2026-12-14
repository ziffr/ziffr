-- Anonymous standing, ticket 8 (spec 0097 Part B): what a view shows is frozen once (`shown`, set at the first read, never changed), so a company
-- cannot move the middle by changing its own value and reading again; and the republish limit is judged inside the publish function under a lock.
alter table peer_standing_views add column shown jsonb;

create or replace function peer_standing_views_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.id is distinct from old.id or new.fund_workspace_id is distinct from old.fund_workspace_id
    or new.company_workspace_id is distinct from old.company_workspace_id or new.company_metric_id is distinct from old.company_metric_id
    or new.peers is distinct from old.peers or new.min_peers is distinct from old.min_peers or new.period_on is distinct from old.period_on
    or (old.shown is not null and new.shown is distinct from old.shown)
    or new.created_at is distinct from old.created_at or (new.created_by is not null and new.created_by is distinct from old.created_by) then
    raise exception 'A published view does not change; withdraw it and publish a new one' using errcode = 'ZF499';
  end if;
  if old.withdrawn_at is not null and new.withdrawn_at is distinct from old.withdrawn_at then
    raise exception 'A withdrawn view does not change' using errcode = 'ZF499';
  end if;
  return new;
end $$;

create or replace function publish_peer_standing_view(p_fund uuid, p_company uuid, p_company_metric integer, p_peers jsonb, p_min integer, p_on date, p_by text, p_fund_event jsonb, p_company_event jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_ids integer[];
  v_live integer;
  v_sources integer;
  v_company_ok boolean;
  v_id uuid;
begin
  -- At most 3 views a day to one company, withdrawn ones counted: judged under a lock of the pair so two publishes at once cannot both pass.
  perform pg_advisory_xact_lock(hashtextextended(p_fund::text || p_company::text, 0));
  if (select count(*) from peer_standing_views where fund_workspace_id = p_fund and company_workspace_id = p_company and created_at > now() - interval '24 hours') >= 3 then raise exception 'Too often' using errcode = 'ZF499'; end if;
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

