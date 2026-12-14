-- Allowed range, spec 0107 (ticket #2642), before the range is switched on (#2583). Add-only.
-- 1. An approval is tied to the value, not the recording: Corrections keep the recording, so the task remembers the mark of the
--    period's value history it was made at, and decide_range_hold answers 'changed' when the value has moved on since.
-- 2. A stale judge's re-hold (settle_range_hold) never overwrites a Lock.

-- The mark of the value now there: the last entry of the period's value history (every overwrite, Correction, Undo and delete
-- adds one; zero while the first value has never been replaced). Read under the period's lock by the decision.
create function public.range_value_mark(p_metric int, p_period date) returns bigint
language sql stable security definer set search_path = public as $$
  select coalesce(max(h.id), 0) from observation_history h where h.metric_id = p_metric and h.period_start = p_period
$$;
revoke execute on function public.range_value_mark(int, date) from public, anon, authenticated;
grant execute on function public.range_value_mark(int, date) to service_role;

-- The mark the range task was made at (a task with none, null, can never be decided).
alter table public.actions add column if not exists held_value_mark bigint;

create or replace function public.decide_range_hold(p_action int, p_by text, p_decision text, p_reject_note text default null, p_hand_back boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare a record; s record; v_latest bigint;
begin
  select metric_id, period_start, held_recording_id, held_value_mark, status, assignee_id into a from actions where id = p_action;
  if not found or a.held_recording_id is null or a.status <> 'open' or a.assignee_id <> p_by then return 'not_yours'; end if;
  perform pg_advisory_xact_lock(a.metric_id, hashtext('add_to_observation:' || a.period_start::text));
  select state, held_for_range, approval_action_id into s from period_states where metric_id = a.metric_id and period_start = a.period_start for update;
  if not found or s.state <> 'approval' or not s.held_for_range or s.approval_action_id is distinct from p_action then return 'not_waiting'; end if;
  select r.id into v_latest from value_recordings r where r.metric_id = a.metric_id and r.period_start = a.period_start and r.undone_at is null order by r.id desc limit 1;
  if v_latest is distinct from a.held_recording_id then return 'changed'; end if;
  -- The approval is tied to the VALUE the task showed: a Correction keeps the recording, so the value's own mark (the history of
  -- the period's values, read under this lock) must be the one the task was made at. A task with no mark never decides.
  if a.held_value_mark is distinct from public.range_value_mark(a.metric_id, a.period_start) then return 'changed'; end if;
  if p_decision = 'approve' then
    update value_recordings set approved_at = now() where metric_id = a.metric_id and period_start = a.period_start and undone_at is null and sender_id <> p_by;
    -- Where the Metric has a Workflow, the range approval alone must not publish: the period stays waiting (state approval, no
    -- longer held for the range) and the Workflow's own check and Approvers judge the value next (p_hand_back).
    update period_states set state = case when p_hand_back then 'approval' else 'published' end, held_for_range = false, approval_step = null, approval_action_id = null, note = null, lock_waits = false,
      outside_approved_by = p_by, outside_approved_at = now(), outside_approved_recording_id = v_latest, updated_at = now()
      where metric_id = a.metric_id and period_start = a.period_start;
    return 'approved';
  elsif p_decision = 'reject' then
    update period_states set state = 'submitted', rejected = true, approval_step = null, approval_action_id = null, note = p_reject_note, updated_at = now()
      where metric_id = a.metric_id and period_start = a.period_start;
    return 'rejected';
  end if;
  raise exception 'Unknown decision %', p_decision;
end $$;

create or replace function public.settle_range_hold(p_metric int, p_period date, p_generation bigint, p_hold jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select * into s from period_states where metric_id = p_metric and period_start = p_period for update;
  -- A Lock that landed after this writer held the period is the Owner's: a stale judge never turns it back into a hold.
  if found and s.state = 'locked' then return; end if;
  if found and s.held_for_range and s.state = 'approval' then
    if s.hold_generation is not distinct from p_generation then
      update period_states set hold_holders = greatest(coalesce(hold_holders, 0) - 1, 0) where metric_id = p_metric and period_start = p_period;
    end if;
    return;
  end if;
  insert into period_states as x (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, rejected, hold_holders, held_was, updated_at)
    values (p_metric, p_period, 'approval', false, false, 0, null, p_hold->>'approval_for', p_hold->>'note', true, false, 0, jsonb_build_object('state', null), now())
    on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
      approval_for = excluded.approval_for, note = excluded.note, held_for_range = true, rejected = false, hold_holders = 0,
      held_was = jsonb_build_object('state', x.state, 'so_far', x.so_far, 'rejected', x.rejected, 'step', x.approval_step, 'action', x.approval_action_id, 'for', x.approval_for, 'note', x.note),
      updated_at = now();
end $$;
