-- The Metrics a Feed was meant to fill when its latest download was made (GLOSSARY: Feed, Automation Template; spec 0130,
-- decision 1): kept on the server only, never in the file. It is what "Check my setup" compares against. One row for a Feed and
-- a Metric; a new download replaces the Feed's rows. It holds no value, key or address, and it dies with its Feed, its Metric
-- and its Workspace. Read and written by the core with the service role only. Adds only; no demo rows are touched.
create table feed_expected_metrics (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  feed_id text not null references feeds(person_id) on delete cascade,
  metric_id bigint not null references metrics(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (feed_id, metric_id)
);
create index feed_expected_metrics_metric_idx on feed_expected_metrics (metric_id);
create index feed_expected_metrics_workspace_idx on feed_expected_metrics (workspace_id);
alter table feed_expected_metrics enable row level security;
revoke all on table feed_expected_metrics from public, anon, authenticated;
select attach_demo_guard('feed_expected_metrics');

-- The demo is read-only for visitors (spec 0051): classify the new table as closed.
insert into demo_closed_tables (table_name, reason) values
  ('feed_expected_metrics', 'Closed until a ticket of spec 0051 opens it: the demo is read-only for visitors.')
on conflict (table_name) do nothing;

-- The inventory of what holds a person (spec 0071): a Feed is a person row, so its expected Metrics go when it is erased.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('feed_expected_metrics', 'feed_id', 'erased', 'row');

-- A row names a Feed and a Metric of its own Workspace only.
create or replace function feed_expected_same_workspace() returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from metrics where id = new.metric_id and workspace_id = new.workspace_id)
     or not exists (select 1 from feeds where person_id = new.feed_id and workspace_id = new.workspace_id) then
    raise exception 'An expected Metric must name a Feed and a Metric of its own Workspace' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger feed_expected_same_workspace before insert or update on feed_expected_metrics for each row execute function feed_expected_same_workspace();
