-- Allowed range, spec 0107 (ticket #2640), before the range is switched on (#2583). Add-only.
-- 1. Release race: a hold counts its holders; a release ends the hold only when it is the last one, so a writer who holds
--    before it writes can never have its outside value released by another writer's judge. Every hold takes a generation.
-- 2. The state a period had before it was held is kept in the row, from inside the lock, and carried through nested holds.
-- 3. Undo holds a restored value that is not known to fit inside its own transaction.
-- 4. A refused lift gives the period back what it had: state, rejected mark, approval step, task (if still open), Approver.

create sequence if not exists public.period_hold_generation;
alter table public.period_states add column if not exists hold_generation bigint;
-- Writers (Corrections, Self-check corrections, Undo) that hold the period and have not yet judged. Zero: held with no one in flight.
alter table public.period_states add column if not exists hold_holders int;
alter table public.period_states add column if not exists held_was jsonb;

drop function if exists public.hold_period_now(int, date, jsonb);
drop function if exists public.release_range_hold(int, date, bigint, text, boolean, boolean);
drop function if exists public.settle_range_hold(int, date, bigint);
drop function if exists public.release_range_hold(int, date, bigint, bigint, text, boolean, boolean, int, int, text, text);

-- Every hold path (this one, record_value_checked, hold_period_for_range, undo_value) gets a fresh generation when it makes a
-- new hold, and every end of a hold clears generation, holders and the remembered state, here and nowhere else.
create or replace function public.end_range_hold() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.state <> 'approval' then new.held_for_range := false; end if;
  if not new.held_for_range then
    new.hold_generation := null; new.hold_holders := null; new.held_was := null;
  elsif tg_op = 'INSERT' or not old.held_for_range then
    new.hold_generation := nextval('public.period_hold_generation');
    -- A hold made by a write that already judged itself (record_value_checked, hold_period_for_range) has no writer in flight: 0.
    -- A writer that holds before it writes (hold_period_now) counts itself in, explicitly.
    new.hold_holders := coalesce(new.hold_holders, 0);
  end if;
  return new;
end $$;

drop trigger if exists period_states_range_hold on public.period_states;
create trigger period_states_range_hold before insert or update on public.period_states
  for each row execute function public.end_range_hold();

-- Holds a period (as before) and returns the generation of the hold. A period that is already held gets one more holder and
-- keeps the state remembered by the first hold: the state is read here, under the lock, never in a step before.
create function public.hold_period_now(p_metric int, p_period date, p_hold jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_gen bigint;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  insert into period_states as s (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, rejected, hold_holders, held_was, updated_at)
    values (p_metric, p_period, 'approval', false, false, 0, null, p_hold->>'approval_for', p_hold->>'note', true, false, 1, jsonb_build_object('state', null), now())
    on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
      approval_for = excluded.approval_for, note = excluded.note, held_for_range = true, rejected = false,
      hold_holders = case when s.held_for_range then coalesce(s.hold_holders, 0) + 1 else 1 end,
      held_was = case when s.held_for_range then coalesce(s.held_was, jsonb_build_object('state', 'submitted', 'so_far', false, 'rejected', false))
        else jsonb_build_object('state', s.state, 'so_far', s.so_far, 'rejected', s.rejected, 'step', s.approval_step, 'action', s.approval_action_id, 'for', s.approval_for, 'note', s.note) end,
      updated_at = now();
  select x.hold_generation into v_gen from period_states x where x.metric_id = p_metric and x.period_start = p_period;
  return v_gen;
end $$;
revoke execute on function public.hold_period_now(int, date, jsonb) from public, anon, authenticated;
grant execute on function public.hold_period_now(int, date, jsonb) to service_role;

-- A writer's judge found its value outside the range: the period stays held, and this writer is no longer in flight. If the
-- hold it was given has ended meanwhile (another writer's value was approved, or a fitting value ended it), this value is still
-- outside: the period is held again, with nobody in flight. A newer hold (another generation) is left as it is: it is held.
create function public.settle_range_hold(p_metric int, p_period date, p_generation bigint, p_hold jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select * into s from period_states where metric_id = p_metric and period_start = p_period for update;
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
revoke execute on function public.settle_range_hold(int, date, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.settle_range_hold(int, date, bigint, jsonb) to service_role;

-- A writer's judge found its value inside the range. Ends the hold only if this is the hold it was given (p_generation), the
-- latest value is still the one judged AND no other writer is in flight (they hold before they write, so their value would
-- otherwise be released unjudged). False: still held, for whoever is left. p_give 'was': the period as it stood (a refused
-- Correction, an Undo); 'after': a written Correction leaves it submitted. Step and Approver come back with it; the task only if still open.
create function public.release_range_hold(p_metric int, p_period date, p_recording bigint, p_generation bigint, p_give text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_latest bigint; s record; w jsonb; v_action int; v_done int;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select r.id into v_latest from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is null order by r.id desc limit 1;
  if v_latest is distinct from p_recording then return false; end if;
  select * into s from period_states where metric_id = p_metric and period_start = p_period for update;
  if not found or not s.held_for_range or s.state <> 'approval' or s.hold_generation is distinct from p_generation or s.held_was is null then return false; end if;
  if coalesce(s.hold_holders, 1) > 1 then
    -- A Correction that is not the last holder has written (or is judged); a refused one may be the last, and must not give back
    -- a published state to the value another Correction wrote: what is left to give back is 'submitted', never the old state.
    update period_states set hold_holders = s.hold_holders - 1,
      held_was = case when p_give = 'after' then jsonb_build_object('state', 'submitted', 'so_far', coalesce((s.held_was->>'so_far')::boolean, false), 'rejected', coalesce((s.held_was->>'rejected')::boolean, false)) else held_was end
      where metric_id = p_metric and period_start = p_period;
    return false;
  end if;
  w := s.held_was;
  if w->>'state' is null then
    delete from period_states where metric_id = p_metric and period_start = p_period;
    return true;
  end if;
  if p_give = 'was' then
    select a.id into v_action from actions a where a.id = (w->>'action')::int and a.status <> 'closed';
    update period_states set state = w->>'state', so_far = coalesce((w->>'so_far')::boolean, false), rejected = coalesce((w->>'rejected')::boolean, false), held_for_range = false,
      approval_step = case when w->>'state' = 'approval' then (w->>'step')::int end, approval_action_id = case when w->>'state' = 'approval' then v_action end,
      approval_for = case when w->>'state' = 'approval' then w->>'for' end, note = case when w->>'state' = 'approval' then w->>'note' end, updated_at = now()
      where metric_id = p_metric and period_start = p_period;
  else
    update period_states set state = 'submitted', so_far = coalesce((w->>'so_far')::boolean, false), rejected = coalesce((w->>'rejected')::boolean, false), held_for_range = false,
      approval_step = null, approval_action_id = null, approval_for = null, note = null, updated_at = now()
      where metric_id = p_metric and period_start = p_period;
  end if;
  get diagnostics v_done = row_count;
  return v_done > 0;
end $$;
revoke execute on function public.release_range_hold(int, date, bigint, bigint, text) from public, anon, authenticated;
grant execute on function public.release_range_hold(int, date, bigint, bigint, text) to service_role;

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
  v_rej boolean;
  v_had boolean;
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
        select ps.rejected into v_rej from period_states ps where ps.metric_id = p_metric and ps.period_start = p_period;
        v_had := found;
        insert into period_states as ps (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, rejected, hold_holders, held_was, updated_at)
          values (p_metric, p_period, 'approval', false, false, 0, null, v_val.submitter_id, null, true, false, 0,
            case when v_had then jsonb_build_object('state', 'submitted', 'so_far', false, 'rejected', coalesce(v_rej, false)) else jsonb_build_object('state', null) end, now())
          on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
            approval_for = excluded.approval_for, note = null, held_for_range = true, rejected = false, hold_holders = 0, held_was = excluded.held_was, updated_at = now();
      end if;
    end if;
  end if;

  update value_recordings set undone_at = now(), undone_history_id = v_undone where id = r.id;
  return jsonb_build_object('empty', v_count = 0, 'rejudge', v_rejudge, 'closed', v_closed);
end;
$$;
