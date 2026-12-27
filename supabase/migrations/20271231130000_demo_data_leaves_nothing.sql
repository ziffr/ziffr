-- Demo Data never leaves its Workspace (spec 0005 of Partner Kits, T5; GLOSSARY: Demo Data). Add-only.

-- 1. A source that holds Demo Data feeds no calculation of another Workspace (otherwise as
--    20271213090200_held_sending_review_fixes.sql).
create or replace function write_calculated_values(p_metric int, p_workspace uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare m metrics%rowtype; n int := 0;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return 0; end if;
  -- Offers first (as a withdrawal does), then the Metric.
  perform 1 from offers o where o.target_workspace_id = p_workspace for share;
  select * into m from metrics where id = p_metric and workspace_id = p_workspace for update;
  if not found or not m.uses_offered_inputs or m.formula is null or m.archived_at is not null or m.calculation_stopped_at is not null then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if not exists (select 1 from workspaces w where w.id = p_workspace and w.accepts_offers
       and w.id <> 'd3e00000-0000-4000-8000-000000000001' and w.practice_for is null and w.trial_ends_at is null) then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if not exists (select 1 from installation_settings s where s.name = 'ZIFFR_OFFERS' and lower(trim(s.value)) in ('true', '1', 'yes')) then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if jsonb_typeof(m.offered_inputs) is distinct from 'array' or jsonb_array_length(m.offered_inputs) = 0 then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if exists (select 1 from (select distinct e->>'metric' as mid from jsonb_array_elements(m.offered_inputs) e) d
      where m.formula ~ ('\{offered:' || d.mid || '\}')
        and not exists (
          select 1 from jsonb_array_elements(m.offered_inputs) e
            join offers o on o.id::text = e->>'offer'
            join metrics sm on sm.id = o.metric_id and sm.workspace_id = o.source_workspace_id and sm.archived_at is null
            join workspaces sw on sw.id = o.source_workspace_id and sw.id <> 'd3e00000-0000-4000-8000-000000000001' and sw.practice_for is null and sw.trial_ends_at is null and not sw.hold_sending and sw.kit_demo_data_at is null
           where e->>'metric' = d.mid and o.target_workspace_id = p_workspace and o.metric_id = d.mid::int
             and o.withdrawn_at is null and o.allow_calculations and o.created_by is not null)) then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  perform set_config('ziffr.calculated_write', 'on', true);
  insert into observations (id, metric_id, period_start, value, value_sealed, submitter_id, source, workspace_id)
    select (r->>'id')::bigint, p_metric, (r->>'period')::date, (r->>'value')::numeric, r->>'value_sealed', null, 'calculated', p_workspace
      from jsonb_array_elements(p_rows) r
     where (select max(o.id) from observations o where o.metric_id = p_metric and o.period_start = (r->>'period')::date) is not distinct from (r->>'prev')::bigint;
  get diagnostics n = row_count;
  perform set_config('ziffr.calculated_write', 'off', true);
  update metrics set calculation_queued_at = null where id = p_metric;
  return n;
end;
$$;

-- 2. Made-up targets for periods that have none, marked in the same statement: what is there is never replaced, and no
--    target is ever stored without its mark.
create function fill_demo_targets(p_metric int, p_workspace uuid, p_saves jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare n int := 0;
begin
  insert into series_values (metric_id, kind, period_start, value, value_sealed, note, made_up)
    select p_metric, 'target', (s->>'period')::date, (s->>'value')::numeric, s->>'sealed', 'Demo data', true
      from jsonb_array_elements(coalesce(p_saves, '[]'::jsonb)) s
     where exists (select 1 from metrics m where m.id = p_metric and m.workspace_id = p_workspace)
  on conflict (metric_id, kind, period_start) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function fill_demo_targets(int, uuid, jsonb) from public, anon, authenticated;
grant execute on function fill_demo_targets(int, uuid, jsonb) to service_role;
