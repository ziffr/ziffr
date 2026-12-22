-- A round of Approval started again for a Hierarchy cell that waited for someone who sees it (GLOSSARY: Approval; spec
-- 0131, ticket #3501). Written only while the recording it was judged on is still the latest non-undone one and the period
-- still waits with nobody asked, so a newer value never inherits the round and two runs never ask twice.
create function public.set_period_state_if_latest(p_metric int, p_period date, p_undos int, p_recording bigint, p_state jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_latest bigint;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select max(r.id) into v_latest from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is null;
  if v_latest is distinct from p_recording then return false; end if;
  if not exists (select 1 from period_states s where s.metric_id = p_metric and s.period_start = p_period and s.state = 'approval' and s.approval_action_id is null and not s.held_for_range) then
    return false;
  end if;
  return set_period_state_unless_undone(p_metric, p_period, p_undos, p_state);
end $$;
revoke execute on function public.set_period_state_if_latest(int, date, int, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.set_period_state_if_latest(int, date, int, bigint, jsonb) to service_role;
