-- Allowed range, spec 0107 (ticket #2640), before the range is switched on (#2583). Add-only.
-- 1. Release race: every hold takes a new generation and a release only ends the hold it was given.
-- 2. Undo holds a restored value that is not known to fit inside its own transaction.
-- 3. A refused lift gives the period back its approval step, its task and its Approver.

create sequence if not exists public.period_hold_generation;
alter table public.period_states add column if not exists hold_generation bigint;

drop function public.hold_period_now(int, date, jsonb);
drop function public.release_range_hold(int, date, bigint, text, boolean, boolean);

-- Holds a period (as before) and returns the new generation: the number of THIS hold. A later hold takes a larger one, so an
-- older judgement can no longer release what a newer writer holds. A sequence, not a counter in the row: the row can go and
-- come back, and a number must never be handed out twice.
create function public.hold_period_now(p_metric int, p_period date, p_hold jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_gen bigint := nextval('public.period_hold_generation');
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  insert into period_states as s (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, rejected, hold_generation, updated_at)
    values (p_metric, p_period, 'approval', false, false, 0, null, p_hold->>'approval_for', p_hold->>'note', true, false, v_gen, now())
    on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
      approval_for = excluded.approval_for, note = excluded.note, held_for_range = true, rejected = false, hold_generation = v_gen, updated_at = now();
  return v_gen;
end $$;
revoke execute on function public.hold_period_now(int, date, jsonb) from public, anon, authenticated;
grant execute on function public.hold_period_now(int, date, jsonb) to service_role;

-- Ends the hold of a period whose value fits, under the same lock, only if the latest value is still the one judged AND the
-- hold is still the one the judge was given (p_generation). False: nothing released (a newer hold or value has its own judge).
-- The step, task and Approver the period had are given back only if that task is still open (p_step etc. null: none).
create function public.release_range_hold(p_metric int, p_period date, p_recording bigint, p_generation bigint, p_state text, p_so_far boolean, p_rejected boolean,
  p_step int default null, p_action int default null, p_for text default null, p_note text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_latest bigint; v_done int; v_action int;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select r.id into v_latest from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is null order by r.id desc limit 1;
  if v_latest is distinct from p_recording then return false; end if;
  if not exists (select 1 from period_states where metric_id = p_metric and period_start = p_period and held_for_range and state = 'approval' and hold_generation is not distinct from p_generation) then
    return false;
  end if;
  if p_state is null then
    delete from period_states where metric_id = p_metric and period_start = p_period and held_for_range and state = 'approval';
    get diagnostics v_done = row_count;
    return v_done > 0;
  end if;
  select a.id into v_action from actions a where a.id = p_action and a.status <> 'closed';
  update period_states set state = p_state, so_far = p_so_far, rejected = p_rejected, held_for_range = false, hold_generation = null,
    approval_step = case when p_state = 'approval' then p_step else null end,
    approval_action_id = case when p_state = 'approval' then v_action else null end,
    approval_for = case when p_state = 'approval' then p_for else null end,
    note = case when p_state = 'approval' then p_note else null end, updated_at = now()
    where metric_id = p_metric and period_start = p_period and held_for_range and state = 'approval';
  get diagnostics v_done = row_count;
  return v_done > 0;
end $$;
revoke execute on function public.release_range_hold(int, date, bigint, bigint, text, boolean, boolean, int, int, text, text) from public, anon, authenticated;
grant execute on function public.release_range_hold(int, date, bigint, bigint, text, boolean, boolean, int, int, text, text) to service_role;

-- 2. undo_value as in 20270310000100_undo_value.sql, except the hold in the branch of a value not settled before.
-- Takes back one recording, or answers why not, in one transaction under the lock record_value takes: a value arriving
-- at the same moment either comes first (and this refuses) or waits (and is applied to the restored value). It names the
-- recording, so two presses never undo two values.
create or replace function undo_value(p_workspace uuid, p_metric int, p_period date, p_recording bigint, p_person text, p_access_key bigint)
returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  r value_recordings%rowtype;
  o observations%rowtype;
  h observation_history%rowtype;
  s record;
  a record;
  v_archived timestamptz;
  v_latest bigint;
  v_count int;
  v_undone bigint;
  v_closed jsonb := '[]'::jsonb;
  v_rejudge boolean := false;
  v_range record;
  v_val record;
  v_hold boolean := false;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select * into r from value_recordings x where x.id = p_recording and x.workspace_id = p_workspace and x.metric_id = p_metric and x.period_start = p_period for update;
  -- Another person's, and for a key another key's, is answered as one that is not there.
  if not found or r.sender_id is distinct from p_person or (p_access_key is not null and r.access_key_id is distinct from p_access_key) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if r.undone_at is not null then return jsonb_build_object('refused', 'undone'); end if;
  if exists (select 1 from value_recordings x where x.metric_id = p_metric and x.period_start = p_period and x.id > r.id) then
    return jsonb_build_object('refused', 'not_latest');
  end if;
  if r.created_at <= now() - interval '24 hours' then return jsonb_build_object('refused', 'too_late'); end if;
  if r.refusal is not null then return jsonb_build_object('refused', r.refusal); end if;
  select m.archived_at into v_archived from metrics m where m.id = p_metric and m.workspace_id = p_workspace;
  if not found then return jsonb_build_object('refused', 'not_found'); end if;
  if v_archived is not null then return jsonb_build_object('refused', 'archived'); end if;

  -- The period and its tasks are held, so no Lock and no Approval lands between these checks and the change.
  select p.state, p.approval_step, p.approval_action_id into s from period_states p where p.metric_id = p_metric and p.period_start = p_period for update;
  if s.state = 'locked' then return jsonb_build_object('refused', 'locked'); end if;
  perform 1 from actions x where x.workspace_id = p_workspace and x.metric_id = p_metric and x.period_start = p_period
    and x.kind = 'task' and x.purpose in ('approval', 'self_check') order by x.id for update;
  if r.approved_at is not null or (s.state = 'approval' and coalesce(s.approval_step, 0) > 0) then return jsonb_build_object('refused', 'approved'); end if;
  if s.state = 'approval' and exists (select 1 from actions x where x.id = s.approval_action_id and x.status = 'closed') then
    return jsonb_build_object('refused', 'being_decided');
  end if;
  if exists (select 1 from actions x join thread_messages t on t.action_id = x.id where x.workspace_id = p_workspace and x.metric_id = p_metric
      and x.period_start = p_period and t.correction_status = 'accepted') then
    return jsonb_build_object('refused', 'corrected');
  end if;

  select * into o from observations x where x.id = r.observation_id and x.workspace_id = p_workspace and x.metric_id = p_metric and x.period_start = p_period for update;
  if not found then return jsonb_build_object('refused', 'changed'); end if;
  if o.original_value is not null or o.original_value_sealed is not null then return jsonb_build_object('refused', 'corrected'); end if;
  if o.entered_by is not null then return jsonb_build_object('refused', 'filled_in'); end if;
  select x.id into v_latest from observations x where x.metric_id = p_metric and x.period_start = p_period order by x.created_at desc, x.id desc limit 1;
  select count(*) into v_count from observations x where x.metric_id = p_metric and x.period_start = p_period;
  if v_latest is distinct from o.id or v_count <> r.value_count or o.created_at is distinct from r.value_created_at
    or (select coalesce(max(x.id), 0) from observation_history x where x.observation_id = o.id) <> r.history_mark then
    return jsonb_build_object('refused', 'changed');
  end if;
  if exists (select 1 from breakdown_rows x where x.observation_id = o.id) then return jsonb_build_object('refused', 'breakdown'); end if;

  if r.op = 'insert' then
    delete from observations where id = o.id;
  else
    select * into h from observation_history x where x.id = r.previous_history_id and x.observation_id = o.id and x.metric_id = p_metric;
    if not found then return jsonb_build_object('refused', 'changed'); end if;
    if r.op = 'overwrite' then
      update observations set value = h.value, value_sealed = h.value_sealed, submitter_id = h.submitter_id, entered_by = h.entered_by,
        source = h.source, access_key_id = r.previous_access_key_id, created_at = h.recorded_at where id = o.id;
    else
      update observations set value = h.value, value_sealed = h.value_sealed where id = o.id;
    end if;
  end if;
  -- The history trigger has just kept the undone value.
  select max(x.id) into v_undone from observation_history x where x.observation_id = o.id and x.id > r.history_mark;
  if v_undone is null then raise exception 'The undone value was not kept.'; end if;

  -- Notes said of the undone value become history; those it had replaced stand again.
  update value_notes set replaced_at = now() where workspace_id = p_workspace and metric_id = p_metric and period_start = p_period
    and observation_id = o.id and id > r.note_mark and replaced_at is null;
  update value_notes set replaced_at = null where workspace_id = p_workspace and metric_id = p_metric and id = any (r.standing_notes) and erased_at is null;

  -- The period's open Approvals and Self-checks are closed, through the one writer of an Action's state.
  for a in select x.id, x.status, x.asker_id, x.assignee_id from actions x where x.workspace_id = p_workspace and x.metric_id = p_metric
      and x.period_start = p_period and x.kind = 'task' and x.purpose in ('approval', 'self_check') and x.status <> 'closed' order by x.id loop
    if change_action_status(p_workspace, a.id, a.status, 'closed', a.asker_id, a.assignee_id) then
      v_closed := v_closed || jsonb_build_object('id', a.id, 'from', a.status);
    end if;
  end loop;

  select count(*) into v_count from observations x where x.metric_id = p_metric and x.period_start = p_period;
  if v_count = 0 then
    -- Empty again: asked for again, and what was waiting for an answer waits again.
    if r.previous_state = 'asked' then
      update period_states set state = 'asked', lock_waits = false, approval_for = null, approval_step = null, approval_action_id = null, note = null, updated_at = now()
        where metric_id = p_metric and period_start = p_period;
    else
      delete from period_states where metric_id = p_metric and period_start = p_period;
    end if;
    update prompts set answered_at = null, answered_source = null where workspace_id = p_workspace and metric_id = p_metric and period_start = p_period and id = any (r.open_prompts);
  elsif r.previous_state in ('published', 'submitted') and r.previous_state_trusted then
    update period_states set state = r.previous_state, lock_waits = r.previous_lock_waits, approval_for = r.previous_approval_for,
        approval_step = null, approval_action_id = null, note = null, updated_at = now()
      where metric_id = p_metric and period_start = p_period;
  else
    -- Not settled before: held as not approved until the Workflow has looked at the restored value again.
    update period_states set state = 'submitted', lock_waits = false, approval_for = null, approval_step = null, approval_action_id = null, note = null, updated_at = now()
      where metric_id = p_metric and period_start = p_period;
    v_rejudge := true;
    -- Allowed range (spec 0107): where the Metric has a range, the restored value is held in THIS transaction unless the
    -- database itself can see that it fits (plain bounds, plain value). A bound or value it cannot read, or one outside, holds:
    -- the core then only judges and releases, so a failure there leaves the value held, never counted.
    select m.allowed_min, m.allowed_max, m.allowed_min_sealed, m.allowed_max_sealed into v_range from metrics m where m.id = p_metric and m.workspace_id = p_workspace;
    if num_nonnulls(v_range.allowed_min, v_range.allowed_max, v_range.allowed_min_sealed, v_range.allowed_max_sealed) > 0 then
      select x.value, x.submitter_id into v_val from observations x where x.metric_id = p_metric and x.period_start = p_period order by x.created_at desc, x.id desc limit 1;
      v_hold := v_val.value is null or v_range.allowed_min_sealed is not null or v_range.allowed_max_sealed is not null
        or (v_range.allowed_min is not null and v_val.value < v_range.allowed_min) or (v_range.allowed_max is not null and v_val.value > v_range.allowed_max);
      if v_hold then
        insert into period_states as ps (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, rejected, hold_generation, updated_at)
          values (p_metric, p_period, 'approval', false, false, 0, null, v_val.submitter_id, null, true, false, nextval('period_hold_generation'), now())
          on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
            approval_for = excluded.approval_for, note = null, held_for_range = true, rejected = false, hold_generation = excluded.hold_generation, updated_at = now();
      end if;
    end if;
  end if;

  update value_recordings set undone_at = now(), undone_history_id = v_undone where id = r.id;
  return jsonb_build_object('empty', v_count = 0, 'rejudge', v_rejudge, 'closed', v_closed);
end;
$$;
