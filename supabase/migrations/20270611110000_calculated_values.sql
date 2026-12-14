-- Calculated Metrics over offered inputs, stored values (spec 0104 ticket 3; GLOSSARY: Derived Metric, Offered Metric).
-- The values of such a Metric are stored as observations of its own (source 'calculated'), written by one function only and only while the
-- Offers behind it are live. Nobody else can write one: the trigger below refuses every other insert or update, so no write path
-- (form, API, import, Workflow, Value Note, Correction) can put a number there, whatever the application does.

-- "Updating": set when a final value of an offered input changes, cleared when the recompute has run.
alter table metrics add column calculation_queued_at timestamptz;
create index metrics_calculation_queued on metrics (calculation_queued_at) where calculation_queued_at is not null;
create index metrics_offered_inputs_gin on metrics using gin (offered_inputs jsonb_path_ops) where uses_offered_inputs;

create function observations_not_calculated() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and ((new.value is not distinct from old.value and new.value_sealed is not distinct from old.value_sealed and new.metric_id = old.metric_id)
    or current_setting('ziffr.sealing_values', true) = 'on') then return new; end if;
  if current_setting('ziffr.calculated_write', true) = 'on' then return new; end if;
  -- An update is judged by the old row too: a row of a calculated Metric cannot be changed, nor moved into or out of one.
  if exists (select 1 from metrics m where m.uses_offered_inputs and (m.id = new.metric_id or (tg_op = 'UPDATE' and m.id = old.metric_id))) then
    raise exception using errcode = 'ZF455', message = 'Calculated values are written by Ziffr only';
  end if;
  return new;
end;
$$;
create trigger observations_not_calculated before insert or update on observations
  for each row execute function observations_not_calculated();

-- A value of an offered input arrived or changed state: the Metrics that read it wait for a recompute (the job clears the mark).
create function queue_calculated_from_observations() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update metrics m set calculation_queued_at = now()
   where m.uses_offered_inputs and m.calculation_queued_at is null
     and exists (select 1 from new_rows n where m.offered_inputs @> jsonb_build_array(jsonb_build_object('metric', n.metric_id)));
  return null;
end;
$$;
create trigger observations_queue_calculated after insert on observations
  referencing new table as new_rows for each statement execute function queue_calculated_from_observations();
create trigger period_states_queue_calculated_ins after insert on period_states
  referencing new table as new_rows for each statement execute function queue_calculated_from_observations();
create trigger period_states_queue_calculated_upd after update on period_states
  referencing new table as new_rows for each statement execute function queue_calculated_from_observations();

-- The one writer. In one transaction, with the Metric row locked: the Metric, its Workspace and every Offer behind it are looked at again,
-- and when anything is not live NOTHING is written (an Offer withdrawn between the job's read and this write writes no value).
-- p_rows: [{ id, period, value, value_sealed, prev }], the ids reserved and the numbers sealed by the caller; prev is the id of the stored value
-- the caller compared with (null: none). A row whose period has another latest value by now (an overlapping run wrote first) is skipped, so two
-- runs never double a period.
create function write_calculated_values(p_metric int, p_workspace uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare m metrics%rowtype; n int := 0;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return 0; end if;
  select * into m from metrics where id = p_metric and workspace_id = p_workspace for update;
  if not found or not m.uses_offered_inputs or m.formula is null or m.archived_at is not null then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if not exists (select 1 from workspaces w where w.id = p_workspace and w.accepts_offers
       and w.id <> 'd3e00000-0000-4000-8000-000000000001' and w.practice_for is null and w.trial_ends_at is null) then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if not exists (select 1 from installation_settings s where s.name = 'ZIFFR_OFFERS' and lower(trim(s.value)) in ('true', '1', 'yes')) then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if jsonb_typeof(m.offered_inputs) is distinct from 'array' or jsonb_array_length(m.offered_inputs) = 0 then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  -- Every Offer behind a formula input is read again and LOCKED (FOR SHARE: a withdrawal waits until this write is done), with its source side:
  -- the source Metric is there and not archived, the source Workspace is an ordinary one, the Offer is live, to this Workspace, and allows
  -- calculations. An entry left over from an earlier formula (its Metric is not in the formula any more) is not an input and is not looked at.
  perform 1 from offers o where o.target_workspace_id = p_workspace for share;
  -- Each Metric the formula reads needs ONE live entry; an earlier Offer of the same Metric that has ended does not matter once another serves it.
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
revoke execute on function write_calculated_values(int, uuid, jsonb) from public, anon, authenticated;
grant execute on function write_calculated_values(int, uuid, jsonb) to service_role;
revoke execute on function queue_calculated_from_observations() from public, anon, authenticated;
