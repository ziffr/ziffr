-- Undo after a Lock that condensed the period (#2815, item 3 of "Feed fold: three lows"; spec 0110; GLOSSARY: Raw Record, Undo, Lock).
-- The roll-up at a Lock deletes the Raw Records that are no longer live, among them those a write had taken out of the figure
-- (superseded, left_at_write = that write). After an unlock, an Undo of that write would bring nothing back and the next value would take the
-- stand-in path. The roll-up now notes on the recording that its superseded Raw Records are gone (value_recordings.raw_condensed), and
-- undo_value refuses such an Undo, before anything is changed, under the period's lock (lock order unchanged: period lock, the
-- observation's row, Raw Records). An Undo of a write that replaced nothing, or whose Raw Records are still there, works as before.
-- Add-only. Down path (by hand): restore undo_value and roll_up_locked_period from 20270718000000, drop the column.
alter table value_recordings add column if not exists raw_condensed boolean not null default false;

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
  v_was text;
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
  -- Condensed (#2815): the Raw Records this write took out of the figure were deleted by a Lock's roll-up; an Undo could not bring them back.
  if r.raw_condensed then return jsonb_build_object('refused', 'condensed'); end if;
  -- Folded (spec 0110, ticket 4): a value whose Raw Records were folded into a summary, or that made the fold, cannot be taken back
  -- from the Raw Records any more; a Correction is the way. Checked before anything is changed.
  if r.raw_write_id is not null and (
       exists (select 1 from raw_records f where f.metric_id = p_metric and f.period_start = p_period and f.fold_write_id = r.raw_write_id)
    or not exists (select 1 from raw_records w where w.metric_id = p_metric and w.period_start = p_period and w.write_id = r.raw_write_id)
  ) then return jsonb_build_object('refused', 'folded'); end if;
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

  -- Raw Records (spec 0110, ticket 3): the write this recording made is taken back in the same transaction: the Raw Records it
  -- made are voided and the ones it took out of the figure are live again, so the live Raw Records make the restored figure
  -- exactly as they made it before. The period's lock and the observation's row are held (the order every writer keeps).
  if r.raw_write_id is not null then
    v_was := current_setting('ziffr.demo_seed', true);
    perform set_config('ziffr.demo_seed', 'on', true);
    update raw_records set state = 'voided' where metric_id = p_metric and period_start = p_period and write_id = r.raw_write_id and state = 'live';
    update raw_records set state = 'live', left_at_write = null where metric_id = p_metric and period_start = p_period and left_at_write = r.raw_write_id and state in ('superseded', 'voided');
    perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  end if;
  update value_recordings set undone_at = now(), undone_history_id = v_undone where id = r.id;
  return jsonb_build_object('empty', v_count = 0, 'rejudge', v_rejudge, 'closed', v_closed);
end;
$$;

-- Roll-up at the Lock: as before, and the recordings whose superseded Raw Records go are noted first (the period's lock is held).
create or replace function public.roll_up_locked_period(p_metric int, p_period date) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_state text; v_was text; v_n bigint;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select state into v_state from period_states where metric_id = p_metric and period_start = p_period;
  if v_state is distinct from 'locked' then return 0; end if;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  update value_recordings v set raw_condensed = true
    where v.metric_id = p_metric and v.period_start = p_period and v.raw_write_id is not null and not v.raw_condensed
      and exists (select 1 from raw_records x where x.metric_id = p_metric and x.period_start = p_period and x.state <> 'live' and x.left_at_write = v.raw_write_id);
  delete from raw_records where metric_id = p_metric and period_start = p_period and state <> 'live';
  get diagnostics v_n = row_count;
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  return v_n;
end $$;

revoke execute on function public.undo_value(uuid, int, date, bigint, text, bigint) from public, anon, authenticated;
grant execute on function public.undo_value(uuid, int, date, bigint, text, bigint) to service_role;
revoke all on function public.roll_up_locked_period(int, date) from public, anon, authenticated;
grant execute on function public.roll_up_locked_period(int, date) to service_role;
