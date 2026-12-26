-- Goals dashboard: a clean grid. Widgets side by side share top and height and both columns end together: before, "Goals overview"
-- and "What changed" ended at different heights, so every widget below started at its own height, "What changed" cut its last
-- entry and the Goal tiles cut their Value Note. The seed function is the one of 20270822120000_demo_goals_layout.sql with only
-- x, y, w, h changed. Demo rows are written, so `ziffr.demo_seed` is on for this transaction (rule 5).
create or replace function prototype_seed_goals()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    ('project-confidence', 'Project confidence', 'How sure the project lead is that the new warehouse system goes live on time, rated every week from Off track to Done.',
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
      values (demo, m_id, p, r.steps[i], r.asked, 'web_form', least(p + interval '1 day 10 hours', now() - interval '10 minutes'));
    end loop;
  end loop;

  -- Tags like every demo Metric: the Tags the demo already has, never new ones (the demo's Tags are a fixed handful).
  insert into metric_tags (metric_id, tag_id, workspace_id)
  select m.id, t.id, demo
  from (values ('team-health-check', 'weekly review'), ('team-health-check', 'operations'), ('project-confidence', 'weekly review'),
               ('project-confidence', 'operations'), ('sprint-goal-met', 'weekly review'), ('sprint-goal-met', 'operations'),
               ('customer-satisfaction', 'customers'), ('customer-satisfaction', 'board'), ('onboarding-experience', 'operations')) as w(slug, tag)
  join metrics m on m.workspace_id = demo and m.slug = w.slug
  join tags t on t.workspace_id = demo and t.name = w.tag
  on conflict do nothing;

  -- The dashboard: from the overview down to one Goal at a time, so it reads as a story. All Ratings the viewer may see, read when drawn.
  insert into dashboards (name, owner_id, workspace_id, intro)
  values ('Goals', 'sara', demo, 'How the team''s Goals are doing: first all of them at a glance, then what moved, what is short of its Target, who still has to check in, and each Goal in detail.')
  returning id into dash;
  -- The key of the 1 to 5 Scale (Then and now), as the core makes it: the first 16 characters of the SHA-256 of the polarity and the Steps.
  five_key := left(encode(sha256(convert_to('["higher",[["1",1],["2",2],["3",3],["4",4],["5",5]]]', 'UTF8')), 'hex'), 16);
  insert into widgets (workspace_id, owner_id, dashboard_id, saved, title, template, metric_ids, settings, x, y, w, h)
  select demo, 'sara', dash, false, v.title, v.template, coalesce((select array_agg(id) from metrics where workspace_id = demo and slug = v.slug), '{}'::int[]), v.settings, v.x, v.y, v.w, v.h
  from (values
    ('Goals overview',   'goals-overview',    null::text,              '{"ratingSource":"all"}'::jsonb, 0, 0, 6, 8),
    ('What changed',     'goals-changes',     null,                    '{"ratingSource":"all"}', 6, 0, 6, 8),
    ('Below target',     'goals-below-target', null,                   '{"ratingSource":"all"}', 0, 8, 6, 8),
    ('Check-in status',  'goals-check-ins',   null,                    '{"ratingSource":"all"}', 6, 8, 6, 8),
    ('Then and now',     'goals-then-now',    null,                    jsonb_build_object('ratingSource', 'all', 'thenNowScale', five_key), 0, 16, 6, 8),
    ('Goals by week',    'goals-heatmap',     null,                    '{"ratingSource":"all","heatmapPeriod":"week"}', 6, 16, 6, 8),
    ('Team health check', 'goal',             'team-health-check',     '{}', 0, 24, 4, 6),
    ('Project confidence', 'goal',            'project-confidence',    '{}', 4, 24, 4, 6),
    ('Sprint goal met',  'goal',              'sprint-goal-met',       '{"scaleAs":"gauge"}', 8, 24, 4, 6),
    ('Customer satisfaction', 'goal',         'customer-satisfaction', '{"scaleAs":"gauge"}', 0, 30, 4, 6),
    ('Onboarding experience', 'goal',         'onboarding-experience', '{}', 4, 30, 4, 6)
  ) as v(title, template, slug, settings, x, y, w, h);
end $function$;

revoke execute on function prototype_seed_goals() from public, anon, authenticated;
grant execute on function prototype_seed_goals() to service_role;

-- Dashboards that already exist: the demo's, and the copies in Practice (Nordwind) Workspaces. Only a dashboard whose layout nobody
-- changed: exactly these eleven widgets, each still at its old place and size (matched by kind and place, as the words of a copy are
-- sealed). One moved, resized, added or removed widget leaves the whole dashboard as it is. Running it again changes nothing.
select set_config('ziffr.demo_seed', 'on', true);
with v(template, x, y, w, h, nx, ny, nw, nh) as (values
    ('goals-overview', 0, 0, 6, 9, 0, 0, 6, 8),
    ('goals-changes', 6, 0, 6, 7, 6, 0, 6, 8),
    ('goals-below-target', 0, 9, 6, 8, 0, 8, 6, 8),
    ('goals-check-ins', 6, 7, 6, 7, 6, 8, 6, 8),
    ('goals-then-now', 0, 17, 6, 7, 0, 16, 6, 8),
    ('goals-heatmap', 6, 14, 6, 8, 6, 16, 6, 8),
    ('goal', 0, 24, 4, 5, 0, 24, 4, 6),
    ('goal', 4, 24, 4, 5, 4, 24, 4, 6),
    ('goal', 8, 24, 4, 5, 8, 24, 4, 6),
    ('goal', 0, 29, 4, 5, 0, 30, 4, 6),
    ('goal', 4, 29, 4, 5, 4, 30, 4, 6)
), unchanged as (
  select d.id, d.workspace_id
  from dashboards d
  join workspaces s on s.id = d.workspace_id and (s.id = 'd3e00000-0000-4000-8000-000000000001' or s.practice_for is not null)
  join widgets g on g.dashboard_id = d.id and g.workspace_id = d.workspace_id
  left join v on v.template = g.template and v.x = g.x and v.y = g.y and v.w = g.w and v.h = g.h
  group by d.id, d.workspace_id
  having count(*) = 11 and count(v.template) = 11 and count(distinct (g.x, g.y)) = 11
)
update widgets g set x = v.nx, y = v.ny, w = v.nw, h = v.nh
from unchanged u, v
where g.dashboard_id = u.id and g.workspace_id = u.workspace_id
  and v.template = g.template and v.x = g.x and v.y = g.y and v.w = g.w and v.h = g.h;
