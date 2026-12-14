-- The demo shows more Threads (GLOSSARY: Thread, Correction): five more Metrics of the made-up shop Northwind, each with a
-- Thread of 3 to 6 steps (question, answer, follow-up, a Correction accepted or declined, a closing) between different
-- people, with the three statuses open, answered and closed. A Thread message has no channel of its own, so the channels
-- show in how each Metric's values first arrived (the source of its values): Teams, Slack, Telegram, email and web form.
-- Made on each demo reset: demo_reset (as in 20261225460000) calls prototype_seed_more_threads last, so the nightly and the
-- 15-minute reset reach them, and a new Installation's first seed too. Periods are the last months (rolling with today);
-- no time is ever ahead of now (20270318000050).

-- One Thread: the question, then its messages in order. p_msgs is a JSON array of {after, by, body, correction, status}:
-- `after` is the time since the previous step; a `correction` with status `accepted` replaces the value, as accepting does.
create or replace function public.prototype_seed_one_thread(p_metric int, p_period date, p_obs bigint, p_asker text, p_assignee text,
  p_status text, p_question text, p_base timestamptz, p_msgs jsonb) returns void
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  latest constant timestamptz := now() - interval '10 minutes';
  t timestamptz := least(p_base, latest); act int; msg jsonb; mt timestamptz; old numeric;
begin
  insert into actions (workspace_id, metric_id, period_start, observation_id, asker_id, assignee_id, question, kind, status, created_at, updated_at)
  values (demo, p_metric, p_period, p_obs, p_asker, p_assignee, p_question, 'question', p_status, t, t) returning id into act;
  for msg in select * from jsonb_array_elements(p_msgs) loop
    t := least(t + (msg->>'after')::interval, latest);
    insert into thread_messages (workspace_id, action_id, author_id, body, correction_value, correction_status, created_at)
    values (demo, act, msg->>'by', msg->>'body', (msg->>'correction')::numeric, msg->>'status', t);
    if msg->>'status' = 'accepted' then
      select value into old from observations where id = p_obs;
      update observations set original_value = old, value = (msg->>'correction')::numeric where id = p_obs;
      insert into audit_events (id, workspace_id, at, actor_id, actor_name, kind, object_type, object_id, object_name, details)
      select nextval('audit_events_id_seq'), demo, least(t + interval '2 minutes', latest), p_asker, (select name from profiles where id = p_asker),
        'correction.accepted', 'metric', p_metric::text, (select name from metrics where id = p_metric),
        jsonb_build_object('period', p_period::text, 'proposed_by', msg->>'by', 'action_id', act);
    end if;
  end loop;
  update actions set updated_at = t where id = act;
end $function$;
revoke execute on function prototype_seed_one_thread(int, date, bigint, text, text, text, text, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function prototype_seed_one_thread(int, date, bigint, text, text, text, text, timestamptz, jsonb) to service_role;

-- One monthly Metric with eight months of values (the last one is last month), its submitter's token, and the Thread on
-- the month the Thread is about (months back from now: 1 is last month).
create or replace function public.prototype_seed_thread_metric(p_slug text, p_name text, p_descr text, p_unit text, p_format text,
  p_decimals int, p_polarity text, p_tmin numeric, p_tmax numeric, p_aggregation text, p_submitter text, p_source text,
  p_vals numeric[], p_back int, p_asker text, p_assignee text, p_status text, p_question text, p_msgs jsonb, p_tags text[]) returns void
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  m int; i int; t text; tag_id uuid; p date; at timestamptz; obs bigint; thread_obs bigint; thread_p date;
begin
  insert into metrics (workspace_id, slug, name, description, unit, format, decimals, period, submission_rule, polarity, target_min, target_max, sources, owner_id, aggregation)
  values (demo, p_slug, p_name, p_descr, p_unit, p_format, p_decimals, 'month', 'overwrite', p_polarity, p_tmin, p_tmax, array[p_source], 'sara', p_aggregation)
  returning id into m;
  insert into tokens (code, metric_id, submitter_id, workspace_id) values ('tk-' || p_submitter || '-' || p_slug, m, p_submitter, demo);
  -- The demo's Tags (the words of prototype_seed_metric_words, so the demo keeps its seven): every demo Metric has some.
  foreach t in array p_tags loop
    select id into tag_id from tags where workspace_id = demo and name = t;
    if tag_id is null then
      tag_id := gen_random_uuid();
      insert into tags (id, workspace_id, name, name_index, created_by)
      values (tag_id, demo, t,
              'p1.' || encode(sha256(convert_to(demo::text, 'UTF8') || '\x00'::bytea || convert_to('tags.name', 'UTF8') || '\x00'::bytea || convert_to(lower(t), 'UTF8')), 'hex'), 'sara');
    end if;
    insert into metric_tags (metric_id, tag_id, workspace_id) values (m, tag_id, demo) on conflict do nothing;
  end loop;
  for i in 1..8 loop
    p := (date_trunc('month', current_date) - make_interval(months => 9 - i))::date;
    at := least(p + interval '1 month' + make_interval(days => 1 + (i % 3), hours => 9 + (i % 4), mins => 12 + i * 5), now() - interval '10 minutes');
    insert into observations (workspace_id, metric_id, period_start, value, submitter_id, source, created_at)
    values (demo, m, p, p_vals[i], p_submitter, p_source, at) returning id into obs;
    if 9 - i = p_back then thread_obs := obs; thread_p := p; end if;
  end loop;
  perform prototype_seed_one_thread(m, thread_p, thread_obs, p_asker, p_assignee, p_status, p_question,
    (select created_at from observations where id = thread_obs) + interval '1 day 4 hours 20 minutes', p_msgs);
end $function$;
revoke execute on function prototype_seed_thread_metric(text, text, text, text, text, int, text, numeric, numeric, text, text, text, numeric[], int, text, text, text, text, jsonb, text[]) from public, anon, authenticated;
grant execute on function prototype_seed_thread_metric(text, text, text, text, text, int, text, numeric, numeric, text, text, text, numeric[], int, text, text, text, text, jsonb, text[]) to service_role;

-- The five Threads.
create or replace function public.prototype_seed_more_threads() returns void
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  -- Monthly recurring revenue, sent by Anna from Teams: closed after a Correction Mia accepted (5 steps).
  perform prototype_seed_thread_metric('monthly-recurring-revenue', 'Monthly recurring revenue', 'Recurring subscription revenue at month end. The steady income the business can count on: when it falls, the cause is a lost plan or a billing problem, not a quiet month.', '€', 'currency',
    0, 'higher', null, null, 'last', 'anna', 'teams', array[38200, 39100, 40400, 41000, 41900, 38600, 44300, 45100]::numeric[], 3, 'mia', 'anna', 'closed',
    'Monthly recurring revenue fell by 8 % this month. Did a big plan end?',
    '[{"after":"3 hours","by":"anna","body":"No plan ended. Two annual plans moved to the new billing system and showed as cancelled for a day."},
      {"after":"1 hour 10 minutes","by":"mia","body":"Then which number is right?"},
      {"after":"2 hours","by":"anna","body":"43,200 € is right. I propose it as a Correction.","correction":43200,"status":"accepted"},
      {"after":"20 hours","by":"mia","body":"Accepted, thank you. Closing this."}]'::jsonb, array['finance','board']);
  -- Conversion rate, sent by Ben from Slack: answered; a Correction declined to keep the real number (5 steps).
  perform prototype_seed_thread_metric('conversion-rate', 'Conversion rate', 'Share of website visitors who placed an order. Shows whether the shop turns visits into sales; the target is at least 2.5 %, and a drop often means a fault in checkout.', '%', 'percent',
    2, 'higher', 2.5, null, 'none', 'ben', 'slack', array[2.4, 2.5, 2.6, 2.5, 2.7, 2.6, 1.9, 2.4]::numeric[], 2, 'sara', 'ben', 'answered',
    'Conversion rate fell to 1.9 %, well below the 2.5 % target. What happened?',
    '[{"after":"2 hours","by":"ben","body":"A checkout bug on phones. Orders failed for six days until we fixed it."},
      {"after":"1 hour","by":"sara","body":"Does the figure include those six days?"},
      {"after":"1 hour 30 minutes","by":"ben","body":"Yes. Without them it would be 2.3 %. I propose that as a Correction.","correction":2.3,"status":"declined"},
      {"after":"3 hours","by":"sara","body":"Declined. The bug did cost us orders, so the real number stays. Thanks for the fast fix."}]'::jsonb, array['sales','customers']);
  -- Average delivery time, sent by Ben from Telegram: open, with a follow-up question waiting (3 steps).
  perform prototype_seed_thread_metric('average-delivery-time', 'Average delivery time', 'Days from order to delivery, averaged over the month. Customers feel it first: slow delivery brings support tickets and returns, so the aim is three days or less.', 'days', 'number',
    1, 'lower', null, 3, 'average', 'ben', 'telegram', array[2.7, 2.8, 2.6, 2.9, 2.8, 2.7, 2.9, 3.8]::numeric[], 1, 'anna', 'ben', 'open',
    'Delivery took 3.8 days on average, above the 3 day target. Which carrier is slow?',
    '[{"after":"5 hours","by":"ben","body":"Holiday volumes, mostly. The new regional carrier is the slowest."},
      {"after":"2 hours","by":"anna","body":"Can you send the split by carrier before our Friday call?"}]'::jsonb, array['customers','operations']);
  -- Inventory value, sent by Ben by email: closed after a Correction Sara accepted (6 steps).
  perform prototype_seed_thread_metric('inventory-value', 'Inventory value', 'Value of stock on hand at cost price. Money tied up in the warehouse: too low means sold-out products, too high means cash that sits on shelves.', '€', 'currency',
    0, 'target', 150000, 220000, 'last', 'ben', 'mail', array[162000, 168000, 171000, 175000, 229000, 181000, 176000, 172000]::numeric[], 4, 'sara', 'ben', 'closed',
    'Inventory value jumped to 229,000 €, above the range. Is that stock real?',
    '[{"after":"4 hours","by":"ben","body":"Part of it is a delivery entered twice in the stock list."},
      {"after":"1 hour","by":"sara","body":"How much of it?"},
      {"after":"2 hours","by":"ben","body":"42,000 €. The right figure is 187,000 €.","correction":187000,"status":"accepted"},
      {"after":"1 hour","by":"sara","body":"Thanks. Will it show up again next month?"},
      {"after":"3 hours","by":"ben","body":"No, the list now refuses a delivery number it already has. Fine to close."}]'::jsonb, array['finance','operations']);
  -- Sick days, sent by Tom from the web form: answered; Mia declined his Correction (5 steps).
  perform prototype_seed_thread_metric('sick-days', 'Sick days', 'Sick days taken across the team. Shows strain and illness waves early; more than ten in a month is the point to look at workload and cover.', 'days', 'number',
    0, 'lower', null, 10, 'sum', 'tom', 'web_form', array[6, 8, 7, 17, 9, 8, 7, 6]::numeric[], 5, 'mia', 'tom', 'answered',
    'Sick days were 17 this month against a limit of 10. Is that a flu wave?',
    '[{"after":"6 hours","by":"tom","body":"Yes, five people were ill in the same week."},
      {"after":"1 hour","by":"mia","body":"Are all 17 days sick days? Some may be parental leave."},
      {"after":"2 hours","by":"tom","body":"Two of them were. I propose 14 as a Correction.","correction":14,"status":"declined"},
      {"after":"4 hours","by":"mia","body":"Declined. Parental leave is booked on its own, so those two days are not in the 17. The number stays."}]'::jsonb, array['operations']);
end $function$;
revoke execute on function prototype_seed_more_threads() from public, anon, authenticated;
grant execute on function prototype_seed_more_threads() to service_role;

-- demo_reset as in 20261225460000, with the five Threads made last.
create or replace function demo_reset(min_gap interval default interval '1 minute') returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare fresh_catalog boolean;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-demo-reset'));
  if exists (select 1 from workspaces where id = 'd3e00000-0000-4000-8000-000000000001' and created_at > now() - min_gap) then
    return false;
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);
  fresh_catalog := not exists (select 1 from catalog_metrics);
  perform prototype_reset();
  perform prototype_seed_breakdowns();
  perform prototype_seed_comparisons();
  perform prototype_seed_stories();
  perform prototype_reset_decks();
  perform prototype_seed_templates();
  perform prototype_seed_themes();
  perform prototype_seed_connectors();
  perform prototype_seed_groups();
  perform prototype_seed_workflows();
  perform prototype_seed_realistic_times();
  perform prototype_seed_period_record();
  perform prototype_seed_memberships();
  perform prototype_seed_gross_margin();
  perform prototype_seed_churn_rate();
  perform prototype_seed_weekly_numbers();
  perform prototype_seed_example_alert();
  perform prototype_seed_more_threads();
  if fresh_catalog then
  update catalog_metrics set aggregation = case
    when name in ('Customer satisfaction','Net Promoter Score','Average delivery time','Body weight') then 'average'
    when name in ('Monthly recurring revenue','Inventory value','Headcount','Cash balance') then 'last'
    when format = 'percent' then 'none' else 'sum' end;
  end if;
  perform set_config('ziffr.demo_seed', 'off', true);
  return true;
end $$;
revoke execute on function demo_reset(interval) from public, anon, authenticated;
grant execute on function demo_reset(interval) to service_role;
