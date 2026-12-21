-- Value Notes in the demo (GLOSSARY: Value Note, spec 0064): a few short sentences on the periods where the demo's line and columns
-- charts move, by made-up people, and on the latest check-in of three Ratings for the Goal tiles. The demo still TAKES no notes: the
-- table stays in demo_closed_tables and the core refuses every write there (value-notes.ts refuseInDemo), so every demo note is one
-- this function made. Which period gets which sentence is read from the numbers as they are when it runs (highest, lowest, latest, a
-- calendar month), so the notes sit on periods that are on screen whatever today's date is. A new seed function that the Demo Reset,
-- `seed.sql` and Docker's first start call after the seeds that make the Metrics and before prototype_seed_showcase. The reset's
-- deletion of the demo's Metrics takes the notes with it; running it again adds nothing. Demo rows only, `ziffr.demo_seed` on for
-- this transaction (rule 5). The words are plain text: openRows reads plain and sealed rows alike.
create or replace function prototype_seed_value_notes() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  n record;
  m record;
  p date;
  obs record;
begin
  if not exists (select 1 from workspaces where id = demo) or (select count(*) from profiles where id in ('sara', 'ben', 'anna', 'mia', 'tom')) < 5 then
    return;
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);
  -- Once only.
  if not exists (select 1 from value_notes where workspace_id = demo) then
    for n in
      -- pick: 'latest', 'high' and 'low' among the last `span` finished periods, or a calendar month number (its latest occurrence).
      select * from (values
        (1, 'cost', 'high', 12, 'ben', 'A shipping invoice looks far too high. We are checking it with the carrier.'),
        (2, 'cost', '1', 17, 'sara', 'Marketing paused after the holiday campaign.'),
        (3, 'cost', '12', 17, 'ben', 'Extra staff and express shipping for the holiday orders.'),
        (4, 'revenue', '11', 17, 'sara', 'Holiday campaign started.'),
        (5, 'revenue', '1', 17, 'anna', 'Quiet start after the holidays, as planned.'),
        (6, 'revenue', '5', 17, 'mia', 'Spring campaign started.'),
        (7, 'revenue', '9', 17, 'anna', 'Signed the Acme wholesale contract.'),
        (8, 'return-rate', 'high', 12, 'ben', 'Bad batch of canvas sneakers: soles came loose. We pulled it.'),
        (9, 'return-rate', 'low', 12, 'mia', 'The new size guide went live.'),
        (10, 'support-tickets', 'high', 12, 'ben', 'Many tickets about loose soles on the canvas sneakers.'),
        (11, 'support-tickets', '12', 12, 'tom', 'Delivery questions piled up before the holidays.'),
        (12, 'support-tickets', '7', 12, 'tom', 'Help centre articles went online.'),
        (13, 'team-health-check', 'latest', 4, 'mia', 'The new rota helps. Fridays still feel stretched.'),
        (14, 'project-confidence', 'latest', 4, 'tom', 'Waiting for the supplier to confirm the delivery date.'),
        (15, 'customer-satisfaction', 'latest', 4, 'anna', 'Customers mention the faster replies.')
      ) as t(ord, slug, pick, span, author, words) order by ord
    loop
      select id, period into m from metrics where workspace_id = demo and slug = n.slug and archived_at is null;
      continue when m.id is null;
      -- One value per finished period (the newest contribution), the last `span` of them; then the one the sentence asks for.
      select c.period_start into p from (
        select o.period_start, o.value from (
          select distinct on (period_start) period_start, value from observations
            where metric_id = m.id and period_start < date_trunc(m.period, current_date)::date
            order by period_start, created_at desc, id desc
        ) o order by o.period_start desc limit n.span
      ) c
      where case when n.pick ~ '^[0-9]+$' then extract(month from c.period_start) = n.pick::int else true end
        and (n.pick not in ('high', 'low') or c.value is not null)
      order by case when n.pick = 'high' then -c.value when n.pick = 'low' then c.value end nulls last, c.period_start desc
      limit 1;
      -- One sentence per period: a later line of the list gives way.
      continue when p is null or exists (select 1 from value_notes v where v.metric_id = m.id and v.period_start = p);
      select id, value, created_at into obs from observations where metric_id = m.id and period_start = p order by created_at desc, id desc limit 1;
      insert into value_notes (workspace_id, metric_id, period_start, kind, observation_id, words, said_of, author_id, source, added_later, created_at)
        values (demo, m.id, p, 'written', obs.id, n.words, obs.value, n.author, 'web_form', false,
                least(obs.created_at + interval '2 hours', now() - interval '5 minutes'));
    end loop;
  end if;
  -- Two line charts name their notes on the chart; every other chart keeps them on hover (spec 0064). Only where nothing is chosen yet.
  update widgets w set settings = w.settings || '{"showNotes":"chart"}'::jsonb
    from dashboards d
    where d.id = w.dashboard_id and d.workspace_id = demo and w.template = 'line' and not w.settings ? 'showNotes'
      and d.name in ('Monthly overview', 'Operations');
end $$;
revoke execute on function prototype_seed_value_notes() from public, anon, authenticated;
grant execute on function prototype_seed_value_notes() to service_role;

-- The demo as it is now.
select prototype_seed_value_notes();
