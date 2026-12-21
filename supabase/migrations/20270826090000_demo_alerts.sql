-- Alerts in the demo (GLOSSARY: Alert, Home; spec 0032, spec 0080): a few standing requests of the made-up people, some of
-- which have fired, so that Home's "Worth a look" shows one. Which level an Alert waits for is read from the numbers as they
-- are when this runs, so a fired one stands on a value that meets it and an armed one on a level not reached, whatever
-- today's date is. NOTHING IS SENT: the rows are written directly in the state they show (no Delivery, no Webhook send, no
-- message claim), the core never checks or sends Alerts of the demo (alert-firing.ts), and none names a Webhook. A visit can
-- still neither make, change nor delete an Alert (alerts.ts refuseInDemo). A new seed function that the Demo Reset, `seed.sql`
-- and Docker's first start call after the seeds that make the Metrics and before prototype_seed_showcase. The reset's deletion
-- of the demo's Metrics takes the Alerts with it; running it again adds nothing. Demo rows only, `ziffr.demo_seed` on for this
-- transaction (rule 5). The level is plain, as the rest of the demo's words are.
create or replace function prototype_seed_alerts() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  a record;
  v record;
  m bigint;
  step numeric;
  lvl numeric;
  at_ timestamptz;
begin
  if not exists (select 1 from workspaces where id = demo) or (select count(*) from profiles where id in ('sara', 'ben', 'anna', 'mia', 'tom')) < 5 then
    return;
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);
  for a in
    -- Sara's are on Metrics she owns: a Practice Workspace copies them as the new person's own (practice-copy.ts).
    select * from (values
      (1, 'sara', 'cost', 'at_or_above', true),
      (2, 'sara', 'revenue', 'at_or_above', false),
      (3, 'sara', 'conversion-rate', 'below', false),
      (4, 'ben', 'support-tickets', 'at_or_above', true),
      (5, 'anna', 'deals-closed', 'at_or_above', true),
      (6, 'mia', 'gross-margin', 'below', true),
      (7, 'tom', 'churn-rate', 'at_or_above', true)
    ) as t(ord, person, slug, kind, fired) order by ord
  loop
    select id into m from metrics where workspace_id = demo and slug = a.slug and archived_at is null;
    continue when m is null or exists (select 1 from alerts where workspace_id = demo and person_id = a.person and metric_id = m and kind = a.kind);
    -- The latest period with a value that is not waiting for Approval or sent back, with the extremes of the last twelve.
    select c.period_start, c.value::numeric as value, c.created_at, max(c.value) over () as high, min(c.value) over () as low into v
      from (
        select * from (
          select distinct on (o.period_start) o.period_start, o.value, o.created_at from observations o
            where o.metric_id = m and not exists (select 1 from period_states s where s.metric_id = m and s.period_start = o.period_start and (s.state = 'approval' or s.rejected))
            order by o.period_start, o.created_at desc, o.id desc
        ) n where n.value is not null order by n.period_start desc limit 12
      ) c order by c.period_start desc limit 1;
    continue when v.value is null or v.value <= 0;
    -- A round level of two figures: just met by the latest value when fired, well beyond the last year when armed.
    lvl := case when a.fired then v.value when a.kind = 'below' then v.low::numeric * 0.9 else v.high::numeric * 1.1 end;
    step := power(10::numeric, floor(log(lvl)) - 1);
    lvl := case
      when a.kind = 'below' and a.fired then (floor(lvl / step) + 1) * step
      when a.kind = 'below' then floor(lvl / step) * step
      when a.fired then floor(lvl / step) * step
      else ceil(lvl / step) * step
    end;
    at_ := least(v.created_at + interval '1 minute', now() - interval '1 hour');
    insert into alerts (id, workspace_id, person_id, metric_id, kind, level, delivery, state, fired_period, fired_at, created_at, updated_at)
      values (nextval(pg_get_serial_sequence('alerts', 'id')), demo, a.person, m, a.kind, trim_scale(lvl)::text, 'usual',
              case when a.fired then 'fired' else 'armed' end, case when a.fired then v.period_start end, case when a.fired then at_ end,
              at_ - interval '60 days', at_);
  end loop;
end $$;
revoke execute on function prototype_seed_alerts() from public, anon, authenticated;
grant execute on function prototype_seed_alerts() to service_role;

-- The demo as it is now.
select prototype_seed_alerts();
