-- Fewer things waiting in the demo (GLOSSARY: Thread, Task, Question, Home). The seed of 20270823130000 left an open Task or Question on
-- nearly every Metric, so Home's "Waiting for you" showed about 25 rows to the person of a Practice Workspace. The same function now
-- closes what it generates, so every Metric still shows its Thread and half a done Task, and keeps three items open for other people.
-- A new migration redefines the function, which the Demo Reset, `seed.sql` and Docker's first start already call. The call below settles
-- an existing demo. Demo rows only, `ziffr.demo_seed` on for this transaction (rule 5). A Practice Workspace made earlier keeps its own
-- copy until its person starts it over.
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
    -- A Task on every second Metric (made open here, marked done below).
    if r.n % 2 = 0 and not exists (select 1 from actions where metric_id = r.id and kind = 'task' and purpose is null) then
      insert into actions (workspace_id, metric_id, period_start, observation_id, asker_id, assignee_id, question, kind, due_date, status, created_at, updated_at)
      values (demo, r.id, r.period_start, r.obs, asker, r.owner_id, case when r.kind = 'rating' then 'Write a short note on why the team rated ' || r.name || ' as it did.' else 'Add a short note to ' || r.name || ' that says where the figures come from.' end, 'task', current_date + (3 + r.n % 5)::int, 'open', least(t + interval '1 day 2 hours', latest), least(t + interval '1 day 2 hours', latest));
    end if;
  end loop;

  -- Settled: a Thread is there to read, not to wait on somebody. Every generated Question gets an answer and is closed, and every
  -- generated Task is marked done. This also settles the rows an earlier version of this function left open.
  for r in
    select id, asker_id, assignee_id, kind, status, question, created_at from actions
    where workspace_id = demo and purpose is null and status in ('open', 'answered') and (
      (kind = 'task' and (question like 'Add a short note to % that says where the figures come from.' or question like 'Write a short note on why the team rated % as it did.'))
      or (kind = 'question' and (
        question like 'Is the latest figure for % final, or will it still change?' or question like 'Is the latest check-in for % final, or can it still change?'
        or question like 'Where do the figures for % come from, and who checks them?' or question like 'Who gives the check-in for %, and how do they decide on it?'
        or question like 'Will % be ready on time next period?' or question like 'Will the next check-in for % be given on time?'
        -- The answered story on Cost: its Correction was accepted and thanked for, so nothing is left to do.
        or question like 'Cost for % looks high. Did something land twice?')))
    order by id
  loop
    t := least(r.created_at + interval '6 hours', latest);
    if r.kind = 'question' then
      if not exists (select 1 from thread_messages where action_id = r.id) then
        insert into thread_messages (workspace_id, action_id, author_id, body, created_at) values
          (demo, r.id, r.assignee_id, case
            when r.question like 'Where do %' then 'They come from our own system. I check them before I enter them.'
            when r.question like 'Who gives %' then 'The team lead gives it, after a short round with the team.'
            else 'Yes, it is planned, and I will say early if that changes.' end, least(r.created_at + interval '3 hours', latest));
      end if;
      if r.question not like 'Cost for %' then
        insert into thread_messages (workspace_id, action_id, author_id, body, created_at) values (demo, r.id, r.asker_id, 'Thanks, that is clear. Closing this.', t);
      end if;
    end if;
    -- The one writer of an Action's status (20261225730000); the time it stamps is then set back to when the Thread ended.
    perform change_action_status(demo, r.id, r.status, 'closed', r.asker_id, r.assignee_id);
    update actions set updated_at = t where id = r.id;
  end loop;

  -- What stays open: a Task and two Questions for two other people, each worded for its Metric. Sara, whose place the person of a
  -- Practice Workspace takes, keeps only the two answered Threads of the story seeds, so nobody has more than about four things waiting.
  for r in
    select m.id, m.owner_id, v.kind, v.asker, v.words, v.days, o.id as obs, o.period_start
    from (values
      ('Deals closed', 'task', 'sara', 'Compare Deals closed with the CRM before the monthly review.', 4),
      ('Sprint goal met', 'question', 'mia', 'What would have helped the team reach more of the sprint goal?', 0),
      ('Customer satisfaction', 'question', 'lena', 'Which comments from customers stood out this time?', 0)
    ) as v(name, kind, asker, words, days)
    join metrics m on m.workspace_id = demo and m.name = v.name and m.owner_id = any(people) and m.owner_id <> v.asker
    join lateral (select id, period_start from observations where metric_id = m.id order by period_start desc, id desc limit 1) o on true
  loop
    if not exists (select 1 from actions where metric_id = r.id and question = r.words) then
      insert into actions (workspace_id, metric_id, period_start, observation_id, asker_id, assignee_id, question, kind, due_date, status, created_at, updated_at)
      values (demo, r.id, r.period_start, r.obs, r.asker, r.owner_id, r.words, r.kind, case when r.kind = 'task' then current_date + r.days end, 'open', latest, latest);
    end if;
  end loop;
end $$;
revoke execute on function prototype_seed_metric_threads() from public, anon, authenticated;
grant execute on function prototype_seed_metric_threads() to service_role;

select prototype_seed_metric_threads();
