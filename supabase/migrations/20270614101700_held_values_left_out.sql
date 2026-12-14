-- Values waiting for approval no longer feed other numbers (GLOSSARY: Approval, Period State, Observation; spec 0107,
-- ticket 1, #2576). A period whose state is 'approval', or that is marked rejected, shows NO number in any chart, Derived
-- Metric, Total, Method, Snapshot or export: the value stays in the record and in the History, and is read by the loaders
-- below only where the caller says so (p_with_held). A running total in progress (state submitted, so_far) and a period an
-- Undo reset (state submitted) keep counting as before: only 'approval' and 'rejected' are left out.
-- Add-only. Nothing here touches demo rows.

-- 1. The rejected mark ----------------------------------------------------------------------------------------------
-- Set by a rejection (a later ticket of spec 0107): the value stays, the period is 'submitted' and is not counted.
alter table public.period_states add column rejected boolean not null default false;
comment on column public.period_states.rejected is 'With state submitted: the value was rejected and is left out of every number until a new value arrives. Cleared by the database whenever the state is not submitted.';

-- The mark can never outlive its state: whatever writes another state (a new value, an Approval, an Undo that puts back a
-- published value, set_period_state_unless_undone, which leaves other columns alone) ends it, so no path can leave a
-- published value hidden. Same shape as end_running_total (20270312000100).
create function public.end_rejected() returns trigger language plpgsql set search_path = public as $$
begin
  if new.state <> 'submitted' then new.rejected := false; end if;
  return new;
end $$;
revoke all on function public.end_rejected() from public, anon, authenticated;
create trigger period_states_rejected before insert or update on public.period_states for each row execute function public.end_rejected();

-- 2. Undo saves and gives back the mark ---------------------------------------------------------------------------------
-- A recording keeps the mark the period had before the value arrived (read as the recording is written, like
-- distrust_running_total), and an Undo puts it back when it puts a 'submitted' period back, so an undone recording gives
-- back exactly what the period was.
alter table public.value_recordings add column previous_rejected boolean not null default false;

create function public.save_rejected_mark() returns trigger language plpgsql set search_path = public as $$
begin
  new.previous_rejected := coalesce((select s.rejected from period_states s where s.metric_id = new.metric_id and s.period_start = new.period_start), false);
  return new;
end $$;
revoke all on function public.save_rejected_mark() from public, anon, authenticated;
create trigger value_recordings_rejected_mark before insert on public.value_recordings for each row execute function public.save_rejected_mark();

-- undo_value sets the period's state first and then writes undone_at: this runs after, and only a 'submitted' period can carry the mark.
create function public.restore_rejected_mark() returns trigger language plpgsql set search_path = public as $$
begin
  if old.undone_at is null and new.undone_at is not null and new.previous_rejected then
    update period_states set rejected = true where metric_id = new.metric_id and period_start = new.period_start and state = 'submitted';
  end if;
  return new;
end $$;
revoke all on function public.restore_rejected_mark() from public, anon, authenticated;
create trigger value_recordings_restore_rejected after update of undone_at on public.value_recordings for each row execute function public.restore_rejected_mark();

-- 3. The loaders ----------------------------------------------------------------------------------------------------------
-- One more argument, p_with_held (default false): without it a period in 'approval' or marked rejected is left out. The old
-- functions are dropped so a named call cannot meet two of the same name. Called by the service role only, as before.
drop function public.latest_observations(uuid, integer[], date, date);
create function public.latest_observations(p_workspace uuid, p_metric_ids integer[] default null, p_from date default null, p_to date default null, p_with_held boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(o) order by o.metric_id, o.period_start), '[]'::jsonb)
  from (
    select distinct on (metric_id, period_start) id, metric_id, period_start, value, value_sealed, submitter_id, source, original_value, original_value_sealed, access_key_id, created_at
    from observations ob
    where workspace_id = p_workspace
      and (p_metric_ids is null or metric_id = any (p_metric_ids))
      and (p_from is null or period_start >= p_from)
      and (p_to is null or period_start <= p_to)
      and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
    order by metric_id, period_start, created_at desc, id desc
  ) o
$$;

drop function public.recent_observations(uuid, integer, integer[]);
create function public.recent_observations(p_workspace uuid, p_points integer, p_metric_ids integer[] default null, p_with_held boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(r) - 'n' order by r.metric_id, r.period_start), '[]'::jsonb)
  from (
    select l.*, row_number() over (partition by l.metric_id order by l.period_start desc) as n
    from (
      select distinct on (metric_id, period_start) id, metric_id, period_start, value, value_sealed, submitter_id, source, original_value, original_value_sealed, access_key_id, created_at
      from observations ob
      where workspace_id = p_workspace and (p_metric_ids is null or metric_id = any (p_metric_ids))
        and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
      order by metric_id, period_start, created_at desc, id desc
    ) l
  ) r
  where r.n <= greatest(p_points, 0)
$$;

-- The Breakdown of a held period is a number too: left out the same way (no caller needs it).
drop function public.latest_breakdowns(uuid, integer[], date, date);
create function public.latest_breakdowns(p_workspace uuid, p_metric_ids integer[], p_from date default null, p_to date default null, p_with_held boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('metric_id', x.metric_id, 'period_start', x.period_start, 'rows', x.rows) order by x.metric_id, x.period_start), '[]'::jsonb)
  from (
    select distinct on (o.metric_id, o.period_start) o.metric_id, o.period_start,
      (select jsonb_agg(jsonb_build_object('id', b.id, 'label', b.label, 'value', b.value, 'value_sealed', b.value_sealed, 'parent_id', b.parent_id) order by b.position, b.id)
         from breakdown_rows b where b.observation_id = o.id and b.workspace_id = p_workspace) as rows
    from observations o
    where o.workspace_id = p_workspace and o.metric_id = any (p_metric_ids)
      and (p_from is null or o.period_start >= p_from)
      and (p_to is null or o.period_start <= p_to)
      and exists (select 1 from breakdown_rows b where b.observation_id = o.id and b.workspace_id = p_workspace)
      and (p_with_held or not exists (select 1 from period_states s where s.metric_id = o.metric_id and s.period_start = o.period_start and (s.state = 'approval' or s.rejected)))
    order by o.metric_id, o.period_start, o.created_at desc, o.id desc
  ) x
$$;
revoke execute on function public.latest_breakdowns(uuid, integer[], date, date, boolean) from public, anon, authenticated;
grant execute on function public.latest_breakdowns(uuid, integer[], date, date, boolean) to service_role;

revoke execute on function public.latest_observations(uuid, integer[], date, date, boolean) from public, anon, authenticated;
revoke execute on function public.recent_observations(uuid, integer, integer[], boolean) from public, anon, authenticated;
grant execute on function public.latest_observations(uuid, integer[], date, date, boolean) to service_role;
grant execute on function public.recent_observations(uuid, integer, integer[], boolean) to service_role;
