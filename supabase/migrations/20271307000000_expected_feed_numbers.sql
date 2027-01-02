-- Expected By and Late Notice (GLOSSARY): when a Feed's number for a period is expected, and who wants to be told when it
-- is late. Null means the default of 3 days after the period ends.
alter table public.metrics add column expected_days smallint check (expected_days between 0 and 90);

-- One row per person and Metric who switched "Tell me if it is late" on. Holds ids only: it goes with its Metric, its
-- person or its Workspace.
create table public.feed_late_tells (
  metric_id int not null references public.metrics(id) on delete cascade,
  person_id text not null references public.profiles(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  -- The last period that needs no mail any more: the one already told of, or the one late at switching on.
  told_period date,
  created_at timestamptz not null default now(),
  primary key (metric_id, person_id)
);
create index on public.feed_late_tells (workspace_id);
alter table public.feed_late_tells enable row level security;
revoke all on table public.feed_late_tells from public, anon, authenticated;

insert into demo_closed_tables (table_name, reason) values
  ('feed_late_tells', 'The demo sends no mail, so nobody is told of a late number there.')
on conflict (table_name) do nothing;
select attach_demo_guard('feed_late_tells');
-- A Showcase Workspace's people are made up: nobody there is told by mail (spec 0098).
create trigger practice_refuses before insert or update on public.feed_late_tells for each row execute function practice_refuses();

-- Personal: the choice goes with the person (erase).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('feed_late_tells', 'person_id', 'erased', 'row')
on conflict (table_name, column_name) do nothing;
