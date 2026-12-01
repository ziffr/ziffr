-- The demo's values never come in later than now (GLOSSARY: Demo Mode, Period Record). The older seed dates last month's
-- values the 2nd to the 5th of this month at midnight, so on the first days of a month they lay ahead, and
-- prototype_seed_realistic_times (20261225460000) left them there. The same went for today's midnight in the first ten
-- minutes of a day. Replaces that function only; demo_reset calls it, so the demo's rows change at its next reset.

create or replace function public.prototype_seed_realistic_times()
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  -- The latest an event may be stamped: ten minutes ago. A period's lock comes after it: five minutes ago. Neither may
  -- itself read as midnight.
  latest timestamptz := now() - interval '10 minutes';
  latest_lock timestamptz := now() - interval '5 minutes';
begin
  if date_trunc('second', latest) = date_trunc('day', latest) then latest := latest - interval '1 second'; end if;
  if date_trunc('second', latest_lock) = date_trunc('day', latest_lock) then latest_lock := latest_lock - interval '1 second'; end if;
  update observations set created_at = least(created_at + make_interval(hours => 8 + (id % 9)::int, mins => ((id * 7) % 60)::int), latest)
    where workspace_id = demo and (created_at = date_trunc('day', created_at) or created_at > now());
  update actions set created_at = least(created_at + interval '10 hours 5 minutes', latest),
    updated_at = least(updated_at + interval '15 hours 20 minutes', latest)
    where workspace_id = demo and (created_at = date_trunc('day', created_at) or created_at > now());
  update thread_messages set created_at = least(created_at + make_interval(hours => 13 + (id % 3)::int, mins => ((id * 11) % 60)::int), latest)
    where workspace_id = demo and (created_at = date_trunc('day', created_at) or created_at > now());
  -- A period the Workflow published or locked did so the day after its last value came in, in the afternoon.
  update period_states s set updated_at = least(
      date_trunc('day', (select max(o.created_at) from observations o where o.metric_id = s.metric_id and o.period_start = s.period_start))
        + interval '1 day' + make_interval(hours => 15 + (s.metric_id % 3)::int, mins => ((s.metric_id * 13) % 60)::int),
      latest_lock)
    where s.workspace_id = demo and s.state in ('published', 'locked')
      and exists (select 1 from observations o where o.metric_id = s.metric_id and o.period_start = s.period_start);
end $function$;
revoke execute on function prototype_seed_realistic_times() from public, anon, authenticated;
grant execute on function prototype_seed_realistic_times() to service_role;
