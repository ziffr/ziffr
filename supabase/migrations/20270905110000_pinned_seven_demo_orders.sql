-- Home counts cards, not pins (GLOSSARY: Pinned Metric, Home): the first Rating checked in weekly and the next Rating share one
-- Progress against target card, so a person may pin seven Metrics when two of them are Ratings, and the core refuses a pin that
-- would make a seventh card. The table's own limit follows (seven, a last guard under the core's check). The demo gets a seventh
-- pin, Orders, so its Home shows six cards. Replaces the function of 20270905100000_demo_cost_spike_lower.sql (the cost fix
-- stays). Demo rows only, `ziffr.demo_seed` on (rule 5).
create or replace function pinned_metrics_max() returns trigger
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('pinned_metrics:' || new.workspace_id::text || ':' || new.person_id));
  if (select count(*) from pinned_metrics p where p.workspace_id = new.workspace_id and p.person_id = new.person_id) >= 7 then
    raise exception using errcode = 'ZF542', message = 'At most 7 Metrics can be pinned';
  end if;
  return new;
end;
$$;

create or replace function prototype_seed_home_pins() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
begin
  if not exists (select 1 from workspaces where id = demo) then
    return;
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);
  -- The spike of the latest month, lowered to 56.5 € per order of that month's Orders.
  update observations o set value = round(56.5 * ord.value)
  from metrics c, metrics n, observations ord
  where c.workspace_id = demo and c.slug = 'cost' and o.metric_id = c.id
    and n.workspace_id = demo and n.slug = 'orders' and ord.metric_id = n.id and ord.period_start = o.period_start
    and o.period_start = (select max(x.period_start) from observations x where x.metric_id = c.id)
    and ord.value > 0 and o.value > 60 * ord.value;
  if not exists (select 1 from profiles where id = 'sara')
     or exists (select 1 from pinned_metrics where workspace_id = demo and person_id = 'sara') then
    return;
  end if;
  insert into pinned_metrics (workspace_id, person_id, metric_id, position)
  select demo, 'sara', m.id, row_number() over (order by w.ord) - 1
  from (values (1, 'revenue'), (2, 'team-health-check'), (3, 'gross-margin'), (4, 'customer-satisfaction'),
               (5, 'average-order-value'), (6, 'cost-per-order'), (7, 'orders')) as w(ord, slug)
  join metrics m on m.workspace_id = demo and m.slug = w.slug and m.archived_at is null;
end $$;
revoke execute on function prototype_seed_home_pins() from public, anon, authenticated;
grant execute on function prototype_seed_home_pins() to service_role;

do $$
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  delete from pinned_metrics where workspace_id = 'd3e00000-0000-4000-8000-000000000001' and person_id = 'sara';
  perform prototype_seed_home_pins();
end $$;
