-- Review fixes to Held Sending (spec 0136, ticket #3662; GLOSSARY: Made-up Value, Held Sending). Add-only.
-- 1. The made-up mark is taken off when a value or where it came from changes, and put back only by an Undo. Sealing a
--    value and moving it to a new key change neither, so the mark stays. No fingerprint of the stored form is kept.
drop trigger observations_z_made_up_follows_value on observations;
drop function observations_made_up_follows_value();
alter table observations drop column made_up_mark;

-- What a superseded value was, for the Undo.
alter table observation_history add column made_up boolean not null default false;

create function observation_history_keeps_made_up() returns trigger
language plpgsql set search_path = public as $$
begin
  new.made_up := coalesce((select o.made_up from observations o where o.id = new.observation_id), false);
  return new;
end $$;
revoke execute on function observation_history_keeps_made_up() from public, anon, authenticated;
create trigger observation_history_keeps_made_up before insert on observation_history
  for each row execute function observation_history_keeps_made_up();

-- A person or an Access Key removed from a value (emptied, as when an account is deleted) is no new submission: only
-- another one in their place is.
create function observations_made_up_follows_value() returns trigger
language plpgsql set search_path = public as $$
begin
  if not old.made_up or current_setting('ziffr.sealing_values', true) = 'on' then return new; end if;
  if old.value is distinct from new.value or old.value_sealed is distinct from new.value_sealed
    or old.source is distinct from new.source or old.created_at is distinct from new.created_at
    or (new.submitter_id is not null and old.submitter_id is distinct from new.submitter_id)
    or (new.access_key_id is not null and old.access_key_id is distinct from new.access_key_id) then
    new.made_up := false;
  end if;
  return new;
end $$;
revoke execute on function observations_made_up_follows_value() from public, anon, authenticated;
create trigger observations_z_made_up_follows_value before update of value, value_sealed, submitter_id, source, access_key_id, created_at on observations
  for each row execute function observations_made_up_follows_value();

-- An Undo (and nothing else) brings the mark back with the value it restores.
create function value_recordings_restore_made_up() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update observations set made_up = true where id = new.observation_id
    and exists (select 1 from observation_history h where h.id = new.previous_history_id and h.observation_id = new.observation_id and h.made_up);
  return null;
end $$;
revoke execute on function value_recordings_restore_made_up() from public, anon, authenticated;
create trigger value_recordings_restore_made_up after update of undone_at on value_recordings
  for each row when (old.undone_at is null and new.undone_at is not null and new.previous_history_id is not null)
  execute function value_recordings_restore_made_up();

-- 2. A source that holds what goes out feeds no calculation of another Workspace (otherwise as
--    20270715100000_calculation_stops_on_erased_maker.sql).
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
            join workspaces sw on sw.id = o.source_workspace_id and sw.id <> 'd3e00000-0000-4000-8000-000000000001' and sw.practice_for is null and sw.trial_ends_at is null and not sw.hold_sending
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
