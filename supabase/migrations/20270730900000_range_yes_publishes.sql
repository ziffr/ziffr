-- One decision with the Workflow (#2806) still publishes under the hold for unapproved values (#3043). Add-only.
create or replace function public.set_period_state_if_recording(p_metric int, p_period date, p_undos int, p_recording bigint, p_by text, p_state jsonb) returns text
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
  -- A yes that counts for the Workflow step is an Approval: the range hold ends here, so the hold for unapproved values
  -- does not take this publication for a mere release of the range.
  update period_states set held_for_range = false where metric_id = p_metric and period_start = p_period and state = 'approval' and held_for_range;
  perform set_period_state_unless_undone(p_metric, p_period, p_undos, p_state);
  return 'written';
end $$;
