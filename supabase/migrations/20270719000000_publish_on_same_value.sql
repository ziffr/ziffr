-- One decision with the Workflow (#2806, GLOSSARY: Approval, Allowed range): the range yes counts for the Workflow step only
-- while the period's latest value is the one it was given on. Until now the core checked that and then wrote, with a few
-- milliseconds between; a newer value landing in them could be overwritten with 'published'. This function does both under
-- the period's advisory lock, the one Undo, add_to_observation and set_period_state_unless_undone take, so no value lands
-- between the check and the write.
-- Lock order, everywhere: the period's advisory lock, then the value_recordings row, the period state, the observation's
-- row, last the period's Raw Records. This function takes only the first two (it reads, then calls the writer that holds
-- the lock already), so it cannot cross the order.
-- Answers 'written', 'undone' (a value of the period was undone since p_undos was counted: nothing written) or 'changed'
-- (the latest value is not p_recording, or the yes on record was not given on it by p_by: nothing written, the caller asks
-- the Approvers as for any value). No new reader, no row of the demo: ziffr.demo_seed is not touched. Add-only.
create function public.set_period_state_if_recording(p_metric int, p_period date, p_undos int, p_recording bigint, p_by text, p_state jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_latest bigint;
  v_marked bigint;
  v_marked_by text;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  if (select count(*) from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is not null) <> p_undos then
    return 'undone';
  end if;
  select max(r.id) into v_latest from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is null;
  select s.outside_approved_recording_id, s.outside_approved_by into v_marked, v_marked_by from period_states s where s.metric_id = p_metric and s.period_start = p_period;
  if p_recording is null or v_latest is distinct from p_recording or v_marked is distinct from p_recording or v_marked_by is distinct from p_by then
    return 'changed';
  end if;
  perform set_period_state_unless_undone(p_metric, p_period, p_undos, p_state);
  return 'written';
end $$;
revoke execute on function public.set_period_state_if_recording(int, date, int, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.set_period_state_if_recording(int, date, int, bigint, text, jsonb) to service_role;
