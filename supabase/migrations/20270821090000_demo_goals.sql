-- The demo shows Goals (ticket #3386; GLOSSARY: Rating, Scale, Step, Target Range, Check-in, Goal tile, Goals overview, Demo Mode,
-- Demo Reset; spec 0122, spec 0124). Before this the demo had no Rating and no Goals widget, so none of the Goals widgets could be
-- shown. Five made-up Ratings with ten check-ins of history each (some late, one missed, one without a schedule), Targets on four of
-- them, and a dashboard "Goals" with one of each Goals widget in an order that reads as a story.
--
-- A seed function of its own, as the pins and the Tags have (prototype_seed_metric_words, 20270505100000): the Demo Reset calls it
-- after the history is seeded (packages/core/src/demo-reset.ts), `supabase/seed.sql` and Docker's first start call it too, and it
-- runs once here for a demo that already exists. Dates are relative to today, so "late" and "done" read the same after every nightly
-- reset. It writes rows of the demo only, with `ziffr.demo_seed` on for its own transaction (the demo guard refuses a write without
-- it; rule 5), and changes nothing when called again. Visitors' changes do not persist (the demo guard); a Snapshot of the dashboard
-- keeps the Goals overview and its kind (names no one); the Check-in status keeps only its counts there.
create or replace function prototype_seed_goals() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  wk constant date := date_trunc('week', current_date)::date;
  mo constant date := date_trunc('month', current_date)::date;
  flow int;
  dash int;
  five jsonb := '[{"label":"1","value":1},{"label":"2","value":2},{"label":"3","value":3},{"label":"4","value":4},{"label":"5","value":5}]';
  five_key text;
  r record;
  m_id int;
  obs_id bigint;
  i int;
  v numeric;
  p date;
begin
  -- A fresh Installation has no demo people when the migrations run (they come with the Demo Reset, `seed.sql` or Docker's first
  -- start, which call this after the people exist): do nothing then.
  if not exists (select 1 from workspaces where id = demo)
     or (select count(*) from profiles where id in ('sara', 'ben', 'anna', 'mia', 'lena', 'tom')) < 6 then
    return;
  end if;
  if exists (select 1 from metrics where workspace_id = demo and slug = 'team-health-check') then
    return;
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);

  -- The Workflow that asks for the check-ins: due one working day after the period, with a reminder.
  insert into workflows (owner_id, name, config, workspace_id)
  values ('sara', 'Goal check-ins', '{"steps":[{"type":"remind","daysBefore":0}],"dueWorkingDays":1}'::jsonb, demo)
  returning id into flow;

  -- Slug, name, what it is for, Scale, period, Target (Step number to reach), owner, who is asked, the Workflow (null: no schedule),
  -- the period of the oldest check-in as weeks or months back, and the Steps from oldest to newest (-1 is Not applicable).
  for r in select * from (values
    ('team-health-check', 'Team health check', 'How the team feels about the work, asked every week: 1 is "we are struggling", 5 is "we are in a good place".',
      five, 'week', 4, 'sara', 'ben', true, 9, array[4,4,4,3,3,4,3,3,2,3], 0),
    ('customer-satisfaction', 'Customer satisfaction', 'How satisfied customers say they are after support and delivery, rated by the head of customer success every month.',
      five, 'month', 4, 'tom', 'lena', true, 9, array[3,3,4,4,5,4,4,5,4], 1),
    ('project-confidence', 'Project confidence', 'How sure the project lead is that the new warehouse system goes live on time, every week.',
      '[{"label":"Off track","value":1},{"label":"At risk","value":2},{"label":"On track","value":3},{"label":"Done","value":4}]'::jsonb,
      'week', 3, 'ben', 'anna', true, 9, array[3,3,3,3,3,2,2,2,1], 1),
    ('onboarding-experience', 'Onboarding experience', 'Whether new colleagues say their first month went well. Asked of each new starter, collected once a month; no fixed schedule.',
      '[{"label":"No","value":1},{"label":"Maybe","value":2},{"label":"Yes","value":3},{"label":"Not applicable","value":null}]'::jsonb,
      'month', 3, 'mia', 'mia', false, 9, array[2,2,3,3,-1,3,3,2,3], 1),
    ('sprint-goal-met', 'Sprint goal met', 'Whether the team met the goal it set for the sprint, a Yes or a No each week. Missed check-ins are what the Check-in status is for.',
      '[{"label":"No","value":1},{"label":"Yes","value":2}]'::jsonb, 'week', 2, 'anna', 'ben', true, 9, array[2,2,1,2,2,2,1], 3)
  ) as t(slug, name, description, scale, period, target, owner, asked, scheduled, back, steps, lag)
  loop
    insert into metrics (workspace_id, slug, name, description, unit, format, decimals, period, submission_rule, polarity, target_min, sources, owner_id, aggregation, kind, scale, workflow_id)
    values (demo, r.slug, r.name, r.description, '', 'number', 0, r.period, 'overwrite', 'higher', r.target, '{}', r.owner, 'last', 'rating', r.scale, case when r.scheduled then flow end)
    returning id into m_id;
    if r.scheduled then
      insert into tokens (code, metric_id, submitter_id, workspace_id) values ('tk-demo-goal-' || r.slug, m_id, r.asked, demo);
    end if;
    -- The newest check-in is `lag` periods back (0: this period's; 3: three weeks without one, so the Goal is late); the others lie
    -- one period apart before it. Each is entered by the person asked, a working day after its period began.
    for i in 1 .. array_length(r.steps, 1) loop
      p := case when r.period = 'week' then wk - 7 * (r.lag + array_length(r.steps, 1) - i)
                else (mo - make_interval(months => r.lag + array_length(r.steps, 1) - i))::date end;
      insert into observations (workspace_id, metric_id, period_start, value, submitter_id, source, created_at)
      values (demo, m_id, p, r.steps[i], r.asked, 'web_form', least(p + interval '1 day 10 hours', now() - interval '10 minutes'))
      returning id into obs_id;
      -- What changed, in the person's words, on the check-ins that moved (and the newest of every Goal).
      if i = array_length(r.steps, 1) or i = array_length(r.steps, 1) - 1 then
        insert into value_notes (workspace_id, metric_id, period_start, kind, observation_id, words, author_id, source, created_at)
        values (demo, m_id, p, 'written', obs_id,
          case r.slug
            when 'team-health-check' then case when i = array_length(r.steps, 1) then 'Better again after the release; two people are still covering the night shift.' else 'Two releases in one week and a lot of overtime.' end
            when 'customer-satisfaction' then case when i = array_length(r.steps, 1) then 'Slightly down: delivery times in the north were long again.' else 'Fast answers from support; the new returns page helps.' end
            when 'project-confidence' then case when i = array_length(r.steps, 1) then 'The supplier moved the scanner delivery by three weeks; go-live date is not safe.' else 'Still at risk: testing is behind and nobody has time for it.' end
            when 'onboarding-experience' then case when i = array_length(r.steps, 1) then 'Both new starters had their laptop on the first day and a buddy from week one.' else 'Access to the shop admin took a week to arrive.' end
            else case when i = array_length(r.steps, 1) then 'Not met: the checkout change was bigger than planned and moved to next sprint.' else 'All stories done, a day early.' end
          end,
          r.asked, 'web_form', least(p + interval '1 day 10 hours 5 minutes', now() - interval '9 minutes'));
      end if;
    end loop;
  end loop;

  -- The dashboard: from the overview down to one Goal at a time, so it reads as a story. All Ratings the viewer may see, read when drawn.
  insert into dashboards (name, owner_id, workspace_id, intro)
  values ('Goals', 'sara', demo, 'How the team''s Goals are doing: first all of them at a glance, then what moved, what is short of its Target, who still has to check in, and each Goal in detail.')
  returning id into dash;
  -- The key of the 1 to 5 Scale (Then and now), as the core makes it: the first 16 characters of the SHA-256 of the polarity and the Steps.
  five_key := left(encode(sha256(convert_to('["higher",[["1",1],["2",2],["3",3],["4",4],["5",5]]]', 'UTF8')), 'hex'), 16);
  insert into widgets (workspace_id, owner_id, dashboard_id, saved, title, template, metric_ids, settings, x, y, w, h)
  select demo, 'sara', dash, false, v.title, v.template, coalesce((select array_agg(id) from metrics where workspace_id = demo and slug = v.slug), '{}'::int[]), v.settings, v.x, v.y, v.w, v.h
  from (values
    ('Goals overview',   'goals-overview',    null::text,              '{"ratingSource":"all"}'::jsonb, 0,  0,  6, 10),
    ('What changed',     'goals-changes',     null,                    '{"ratingSource":"all"}', 6,  0,  6, 15),
    ('Below target',     'goals-below-target', null,                   '{"ratingSource":"all"}', 0,  10, 6, 11),
    ('Check-in status',  'goals-check-ins',   null,                    '{"ratingSource":"all"}', 6,  15, 6, 10),
    ('Then and now',     'goals-then-now',    null,                    jsonb_build_object('ratingSource', 'all', 'thenNowScale', five_key), 0, 25, 6, 9),
    ('Goals by week',    'goals-heatmap',     null,                    '{"ratingSource":"all","heatmapPeriod":"week"}', 6, 25, 6, 9),
    ('Team health check', 'goal',             'team-health-check',     '{}', 0,  34, 4, 7),
    ('Project confidence', 'goal',            'project-confidence',    '{}', 4,  34, 4, 7),
    ('Sprint goal met',  'goal',              'sprint-goal-met',       '{"scaleAs":"gauge"}', 8, 34, 4, 7),
    ('Customer satisfaction', 'goal',         'customer-satisfaction', '{"scaleAs":"gauge"}', 0, 41, 4, 7),
    ('Onboarding experience', 'goal',         'onboarding-experience', '{}', 4, 41, 4, 7)
  ) as v(title, template, slug, settings, x, y, w, h);
end $$;
revoke execute on function prototype_seed_goals() from public, anon, authenticated;
grant execute on function prototype_seed_goals() to service_role;

-- Once for a demo that already exists.
select prototype_seed_goals();
