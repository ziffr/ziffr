-- Small races around running totals and Undo (spec 0077, ticket #1539; GLOSSARY: Undo, Submission Rule, Due Date).
-- Add-only.

-- A run claims a running total before it takes it onward, so that two runs at once never both finish it and send its
-- messages twice. The claim is a time, so that one left by a run that stopped is taken over.
alter table public.period_states add column finishing_since timestamptz;
comment on column public.period_states.finishing_since is 'Set while one run takes a running total onward (so_far). A claim some minutes old counts as free.';

-- Only a 'submitted' period is a running total, and only a running total is claimed: whatever writes another state,
-- such as an Undo that empties a period that was asked for, ends both.
create function public.end_running_total() returns trigger language plpgsql set search_path = public as $$
begin
  if new.state <> 'submitted' then new.so_far := false; end if;
  if not new.so_far then new.finishing_since := null; end if;
  return new;
end $$;
revoke all on function public.end_running_total() from public, anon, authenticated;
create trigger period_states_running_total before insert or update on public.period_states for each row execute function public.end_running_total();

-- The periods an Undo emptied before this: asked for again, and no total.
do $$
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  update public.period_states set so_far = false where so_far and state = 'asked';
  perform set_config('ziffr.demo_seed', 'off', true);
end $$;

-- Writes what a Workflow step decided about a period, unless a value of it was undone since the step began (p_undos
-- undone values then). It takes the lock undo_value takes, so no Undo lands between the check and the write. p_state
-- holds the columns, its note already sealed; approval_for and note stay as they are where p_state does not name them.
-- Answers whether it wrote.
create function public.set_period_state_unless_undone(p_metric int, p_period date, p_undos int, p_state jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  if (select count(*) from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is not null) <> p_undos then
    return false;
  end if;
  insert into period_states as s (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, updated_at)
    values (p_metric, p_period, p_state->>'state', coalesce((p_state->>'so_far')::boolean, false), coalesce((p_state->>'lock_waits')::boolean, false),
      (p_state->>'approval_step')::int, (p_state->>'approval_action_id')::int, p_state->>'approval_for', p_state->>'note', now())
    on conflict (metric_id, period_start) do update set state = excluded.state, so_far = excluded.so_far, lock_waits = excluded.lock_waits,
      approval_step = excluded.approval_step, approval_action_id = excluded.approval_action_id,
      approval_for = case when p_state ? 'approval_for' then excluded.approval_for else s.approval_for end,
      note = case when p_state ? 'note' then excluded.note else s.note end,
      updated_at = excluded.updated_at;
  return true;
end $$;
revoke execute on function public.set_period_state_unless_undone(int, date, int, jsonb) from public, anon, authenticated;
grant execute on function public.set_period_state_unless_undone(int, date, int, jsonb) to service_role;
