-- Allowed range, spec 0107 (ticket #2581): a Correction or an Undo changes a period's value after the write, so the period is
-- held FIRST (this function, no read that could fail, no check of the recording), judged next, and released only once the
-- value fits (the second function). Nothing is ever counted while it waits to be judged.

-- Holds a period under the lock every write takes. No comparison with the latest recording: a Correction changes the number
-- under the same recording, and a failed read must still hold. It also clears approval_action_id, so a task that showed the
-- old number can no longer be decided (decide_range_hold needs the period to wait on that very task).
create function public.hold_period_now(p_metric int, p_period date, p_hold jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  insert into period_states as s (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, rejected, updated_at)
    values (p_metric, p_period, 'approval', false, false, 0, null, p_hold->>'approval_for', p_hold->>'note', true, false, now())
    on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
      approval_for = excluded.approval_for, note = excluded.note, held_for_range = true, rejected = false, updated_at = now();
  return true;
end $$;
revoke execute on function public.hold_period_now(int, date, jsonb) from public, anon, authenticated;
grant execute on function public.hold_period_now(int, date, jsonb) to service_role;

-- Ends the hold of a period whose value fits the range, under the same lock, and only if the latest value is still the one
-- that was judged (a newer value has its own check and its own hold). The state it had before is given back by the caller.
create function public.release_range_hold(p_metric int, p_period date, p_recording bigint, p_state text, p_so_far boolean, p_rejected boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_latest bigint; v_done int;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select r.id into v_latest from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is null order by r.id desc limit 1;
  if v_latest is distinct from p_recording then return false; end if;
  -- No state before (p_state null): the row the hold made goes again.
  if p_state is null then
    delete from period_states where metric_id = p_metric and period_start = p_period and held_for_range and state = 'approval';
    get diagnostics v_done = row_count;
    return v_done > 0;
  end if;
  update period_states set state = p_state, so_far = p_so_far, rejected = p_rejected, held_for_range = false, approval_step = null, approval_action_id = null,
    approval_for = null, note = null, updated_at = now()
    where metric_id = p_metric and period_start = p_period and held_for_range and state = 'approval';
  get diagnostics v_done = row_count;
  return v_done > 0;
end $$;
revoke execute on function public.release_range_hold(int, date, bigint, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.release_range_hold(int, date, bigint, text, boolean, boolean) to service_role;
