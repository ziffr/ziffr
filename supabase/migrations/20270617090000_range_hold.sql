-- A value outside a Metric's Allowed range waits for Approval, with no Workflow needed (GLOSSARY: Allowed range, Approval,
-- Period State; spec 0107, ticket 4a, #2579). Add-only. Nothing here touches demo rows. A Metric with no range behaves as before:
-- the new write step treats "no range" as "fits".
-- Renumbered from 20270616090000 (two migrations had that version); every statement can run again, in case an Installation already applied it under the old version.

-- 1. What a held period and its task remember ------------------------------------------------------------------------------
-- The id of the recording (value_recordings) of the value a range task showed: approving or rejecting refuses when the period's latest recording is another one (an overwrite keeps the observation's id, a recording is new every time).
alter table public.actions add column held_recording_id bigint;
-- At most one open range task per held period (the hold is safe to repeat).
create unique index if not exists actions_one_open_range_task on public.actions (metric_id, period_start) where held_recording_id is not null and status = 'open';

-- The period waits because of the range (not a Workflow step), and who approved a value that lies outside it, and when.
alter table public.period_states add column held_for_range boolean not null default false;
alter table public.period_states add column outside_approved_by text references public.profiles(id) on delete set null;
alter table public.period_states add column outside_approved_at timestamptz;
alter table public.period_states add column outside_approved_recording_id bigint;

-- The hold can never outlive its state: whatever writes another state ends it (same shape as end_rejected).
create or replace function public.end_range_hold() returns trigger language plpgsql set search_path = public as $$
begin
  if new.state <> 'approval' then new.held_for_range := false; end if;
  return new;
end $$;
revoke all on function public.end_range_hold() from public, anon, authenticated;
drop trigger if exists period_states_range_hold on public.period_states;
create trigger period_states_range_hold before insert or update on public.period_states for each row execute function public.end_range_hold();

-- 2. The write step --------------------------------------------------------------------------------------------------------
-- record_value, then in the same transaction: the rejected mark is cleared (a value arrived), and the period is held when the
-- core says the value lies outside the range (p_hold: the sealed note and who sent it) or released from a range hold when it
-- fits (p_fits). A crash cannot leave a value recorded but not held.
create or replace function public.record_value_checked(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text default null, p_hold jsonb default null, p_fits boolean default false
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_rej boolean;
begin
  v_id := public.record_value(p_metric, p_period, p_op, p_new_id, p_value, p_value_sealed, p_submitter, p_source, p_access_key, p_imported, p_expect_id, p_expect_count, p_expect_value, p_expect_rows, p_rows, p_entered_by);
  select rejected into v_rej from period_states where metric_id = p_metric and period_start = p_period;
  update period_states set rejected = false where metric_id = p_metric and period_start = p_period and rejected;
  if p_hold is not null then
    insert into period_states as s (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, updated_at)
      values (p_metric, p_period, 'approval', false, false, 0, null, p_hold->>'approval_for', p_hold->>'note', true, now())
      on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
        approval_for = excluded.approval_for, note = excluded.note, held_for_range = true, updated_at = now();
  elsif p_fits then
    update period_states set state = 'published', approval_step = null, approval_action_id = null, approval_for = null, note = null, updated_at = now()
      where metric_id = p_metric and period_start = p_period and ((state = 'approval' and held_for_range) or (state = 'submitted' and coalesce(v_rej, false) and not so_far));
  end if;
  return v_id;
end $$;
revoke execute on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean) to service_role;

-- 3. The decision ------------------------------------------------------------------------------------------------------------
-- Approve or reject a range task in one step, under the period's lock and the period's row lock: the task must be open and
-- the person's, the period must still wait on it, and the period's latest value must still be the one the task showed.
-- Answers 'approved', 'rejected', 'not_yours', 'not_waiting' or 'changed'. Approving makes the value official (published),
-- marks who approved it outside the range, and ends the sender's Undo; rejecting keeps the value, sets the period to
-- 'submitted' and marks it rejected in the one statement (never state first and mark after).
create or replace function public.decide_range_hold(p_action int, p_by text, p_decision text, p_reject_note text default null, p_hand_back boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare a record; s record; v_latest bigint;
begin
  select metric_id, period_start, held_recording_id, status, assignee_id into a from actions where id = p_action;
  if not found or a.held_recording_id is null or a.status <> 'open' or a.assignee_id <> p_by then return 'not_yours'; end if;
  perform pg_advisory_xact_lock(a.metric_id, hashtext('add_to_observation:' || a.period_start::text));
  select state, held_for_range, approval_action_id into s from period_states where metric_id = a.metric_id and period_start = a.period_start for update;
  if not found or s.state <> 'approval' or not s.held_for_range or s.approval_action_id is distinct from p_action then return 'not_waiting'; end if;
  select r.id into v_latest from value_recordings r where r.metric_id = a.metric_id and r.period_start = a.period_start and r.undone_at is null order by r.id desc limit 1;
  if v_latest is distinct from a.held_recording_id then return 'changed'; end if;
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
revoke execute on function public.decide_range_hold(int, text, text, text, boolean) from public, anon, authenticated;
grant execute on function public.decide_range_hold(int, text, text, text, boolean) to service_role;

-- 4. Holding a restored value ------------------------------------------------------------------------------------------------
-- An Undo can bring back a value that lies outside the range. Hold its period under the same lock a write takes, and only if
-- the latest value is still the one that was checked (a newer value has its own check). True when it was held.
create or replace function public.hold_period_for_range(p_metric int, p_period date, p_recording bigint, p_hold jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_latest bigint;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select r.id into v_latest from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is null order by r.id desc limit 1;
  if v_latest is distinct from p_recording then return false; end if;
  insert into period_states as s (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, rejected, updated_at)
    values (p_metric, p_period, 'approval', false, false, 0, null, p_hold->>'approval_for', p_hold->>'note', true, false, now())
    on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
      approval_for = excluded.approval_for, note = excluded.note, held_for_range = true, rejected = false, updated_at = now();
  return true;
end $$;
revoke execute on function public.hold_period_for_range(int, date, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.hold_period_for_range(int, date, bigint, jsonb) to service_role;

-- 5. Who approved a value outside the range (spec 0107): a person column, so erasing a person (spec 0071) must say what it does.
-- It is history of a published value: kept, as the other decision columns are; the profile stays as a Deleted person.
insert into person_references (table_name, column_name, treatment, erasing)
  select 'period_states', 'outside_approved_by', 'kept', null
  where not exists (select 1 from person_references where table_name = 'period_states' and column_name = 'outside_approved_by');
