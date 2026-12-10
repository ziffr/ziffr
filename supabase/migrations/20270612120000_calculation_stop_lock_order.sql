-- Calculated Metrics over offered inputs, lock order (spec 0104 ticket 4 review): the writer locked the target Metric and then the Offers; a withdrawal
-- locks the Offer and its trigger then updates the Metric: opposite orders, so Postgres could kill the source's withdrawal because of the target's job.
-- Now the writer takes the Offers lock FIRST, as the withdrawal does, and the trigger can never fail the withdrawal: a failed mark only warns, and the
-- writer's own in-transaction check of live Offers still stops new values.
create or replace function stop_calculations_of_offer() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and not ((old.withdrawn_at is null and new.withdrawn_at is not null) or (old.allow_calculations and not new.allow_calculations)) then return new; end if;
  begin
    update metrics m set calculation_stopped_at = now(), calculation_queued_at = null
     where m.uses_offered_inputs and m.calculation_stopped_at is null and m.workspace_id = old.target_workspace_id
       and m.offered_inputs @> jsonb_build_array(jsonb_build_object('offer', old.id::text))
       and m.formula ~ ('\{offered:' || old.metric_id || '\}')
       and not exists (
         select 1 from jsonb_array_elements(m.offered_inputs) e join offers x on x.id::text = e->>'offer'
          where e->>'metric' = old.metric_id::text and x.id <> old.id and x.withdrawn_at is null and x.allow_calculations);
  exception when others then
    raise warning 'a calculated Metric could not be marked stopped';
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;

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
            join workspaces sw on sw.id = o.source_workspace_id and sw.id <> 'd3e00000-0000-4000-8000-000000000001' and sw.practice_for is null and sw.trial_ends_at is null
           where e->>'metric' = d.mid and o.target_workspace_id = p_workspace and o.metric_id = d.mid::int
             and o.withdrawn_at is null and o.allow_calculations)) then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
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
