-- Every demo dashboard explains itself: an introduction (GLOSSARY: Dashboard) shown on the Dashboards list card and at the top of the
-- dashboard. Only Goals and "October in short" had one. A new seed function sets it for the others, by name, and only where the
-- dashboard has none yet, so a text the demo's owner wrote stays and a second call changes nothing. The Demo Reset, `seed.sql` and
-- Docker's first start call it after the seeds that make the dashboards (a new function, so no old seed function is copied). The
-- Practice Workspace copy carries the introductions over (packages/core/src/practice-copy.ts, copyWords). Demo rows only,
-- `ziffr.demo_seed` on for this transaction (rule 5).
create or replace function prototype_seed_dashboard_intros() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  update dashboards d set intro = t.intro
  from (values
    ('Monthly overview', 'The month at a glance for the whole company: revenue, margin, cost and support tickets as big numbers, then how cost and revenue moved over the last months. Start at the top, and open any number to see where it comes from.'),
    ('Operations', 'How the operations team is doing day to day: support tickets and returns over the last twelve months, with the Target drawn in. Look for a line that drifts away from it.'),
    ('Weekly numbers', 'The few numbers the team reports every week, each with the latest week next to the one before. Use it for the Monday check: which numbers moved, and which are still waiting for a value.')
  ) as t(name, intro)
  where d.workspace_id = demo and d.name = t.name and coalesce(d.intro, '') = '';
end $$;
revoke execute on function prototype_seed_dashboard_intros() from public, anon, authenticated;
grant execute on function prototype_seed_dashboard_intros() to service_role;

-- The demo as it is now.
select prototype_seed_dashboard_intros();

-- Every demo Metric shows a Thread, and about half of them a Task (GLOSSARY: Thread, Question, Task). Those with no Question of their
-- own yet get one or two short Threads between made-up people (about the latest value, nothing that states a figure), those with no Task
-- get one open Task on every second Metric, due a few days from the day the seed runs. A Rating's wording speaks of check-ins. Rows are written directly, so nothing is sent to anyone; the Practice Workspace copy (practice-copy.ts) carries them over.
-- Called by the Demo Reset, `seed.sql` and Docker's first start after the seeds that make the Metrics; running it again adds nothing.
create or replace function prototype_seed_metric_threads() returns void language plpgsql security definer set search_path = public as $$
declare
  demo constant uuid := 'd3e00000-0000-4000-8000-000000000001';
  latest constant timestamptz := now() - interval '10 minutes';
  people constant text[] := array['sara', 'ben', 'anna', 'mia', 'lena', 'tom'];
  r record;
  asker text;
  t timestamptz;
  act int;
begin
  if not exists (select 1 from workspaces where id = demo) or (select count(*) from profiles where id = any(people)) < 6 then
    return;
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);
  for r in
    select m.id, m.name, m.kind, m.owner_id, row_number() over (order by m.id) as n, o.id as obs, o.period_start, o.created_at as at
    from metrics m
    join lateral (select id, period_start, created_at from observations where metric_id = m.id order by period_start desc, id desc limit 1) o on true
    where m.workspace_id = demo and m.owner_id = any(people)
    order by m.id
  loop
    -- The person who asks: never the Metric's owner, who answers.
    asker := people[1 + (r.n % 6)::int];
    if asker = r.owner_id then asker := people[1 + ((r.n + 1) % 6)::int]; end if;
    t := least(r.at + interval '1 day 3 hours', latest);
    if not exists (select 1 from actions where metric_id = r.id and kind = 'question' and purpose is null) then
      if r.n % 3 = 0 then
        -- Answered: is the latest value final?
        insert into actions (workspace_id, metric_id, period_start, observation_id, asker_id, assignee_id, question, kind, status, created_at, updated_at)
        values (demo, r.id, r.period_start, r.obs, asker, r.owner_id, case when r.kind = 'rating' then 'Is the latest check-in for ' || r.name || ' final, or can it still change?' else 'Is the latest figure for ' || r.name || ' final, or will it still change?' end, 'question', 'answered', t, t) returning id into act;
        insert into thread_messages (workspace_id, action_id, author_id, body, created_at) values
          (demo, act, r.owner_id, case when r.kind = 'rating' then 'It is final. I gave it after talking with the team.' else 'It is final. I checked it against the source before entering it.' end, least(t + interval '2 hours', latest));
      elsif r.n % 3 = 1 then
        -- Closed: why does the latest value look different?
        insert into actions (workspace_id, metric_id, period_start, observation_id, asker_id, assignee_id, question, kind, status, created_at, updated_at)
        values (demo, r.id, r.period_start, r.obs, asker, r.owner_id, case when r.kind = 'rating' then 'The latest check-in for ' || r.name || ' is lower than before. What made the team rate it that way?' else 'The latest figure for ' || r.name || ' looks different from the months before. Is there a reason?' end, 'question', 'closed', t, t) returning id into act;
        insert into thread_messages (workspace_id, action_id, author_id, body, created_at) values
          (demo, act, r.owner_id, case when r.kind = 'rating' then 'Yes, something one-off happened this period. The check-in reflects how it really felt.' else 'Yes, something one-off happened this period. The entry itself is correct.' end, least(t + interval '3 hours', latest)),
          (demo, act, asker, 'Thanks, that explains it. Closing this.', least(t + interval '5 hours', latest));
      else
        -- Open: where do the numbers come from?
        insert into actions (workspace_id, metric_id, period_start, observation_id, asker_id, assignee_id, question, kind, status, created_at, updated_at)
        values (demo, r.id, r.period_start, r.obs, asker, r.owner_id, case when r.kind = 'rating' then 'Who gives the check-in for ' || r.name || ', and how do they decide on it?' else 'Where do the figures for ' || r.name || ' come from, and who checks them?' end, 'question', 'open', t, t);
      end if;
    end if;
    -- A second, short question on every third Metric, still waiting for an answer.
    if r.n % 3 = 0 and not exists (select 1 from actions where metric_id = r.id and kind = 'question' and purpose is null and status = 'open') then
      insert into actions (workspace_id, metric_id, period_start, observation_id, asker_id, assignee_id, question, kind, status, created_at, updated_at)
      values (demo, r.id, r.period_start, r.obs, case when people[1 + ((r.n + 2) % 6)::int] = r.owner_id then people[1 + ((r.n + 3) % 6)::int] else people[1 + ((r.n + 2) % 6)::int] end, r.owner_id, case when r.kind = 'rating' then 'Will the next check-in for ' || r.name || ' be given on time?' else 'Will ' || r.name || ' be ready on time next period?' end, 'question', 'open', least(t + interval '1 day', latest), least(t + interval '1 day', latest));
    end if;
    -- A Task on every second Metric: an open one, due in the next days.
    if r.n % 2 = 0 and not exists (select 1 from actions where metric_id = r.id and kind = 'task' and purpose is null) then
      insert into actions (workspace_id, metric_id, period_start, observation_id, asker_id, assignee_id, question, kind, due_date, status, created_at, updated_at)
      values (demo, r.id, r.period_start, r.obs, asker, r.owner_id, case when r.kind = 'rating' then 'Write a short note on why the team rated ' || r.name || ' as it did.' else 'Add a short note to ' || r.name || ' that says where the figures come from.' end, 'task', current_date + (3 + r.n % 5)::int, 'open', least(t + interval '1 day 2 hours', latest), least(t + interval '1 day 2 hours', latest));
    end if;
  end loop;
end $$;
revoke execute on function prototype_seed_metric_threads() from public, anon, authenticated;
grant execute on function prototype_seed_metric_threads() to service_role;

select prototype_seed_metric_threads();
