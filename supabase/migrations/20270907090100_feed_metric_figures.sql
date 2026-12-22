-- Feed figures (spec 0130, decision 3; GLOSSARY: Feed figure): which figure of the other system a Feed brings in for a Metric, a short text
-- such as `closed` or `closed:owner=1234567`, set on the Feed's row under Who submits. Adds only; no demo rows are touched.
-- The text is only a lookup key for the program that reads it: 1 to 80 characters of a-z 0-9 : = . _ - (checked here and again by the core).
-- One row at most per Feed and Metric. It goes with the Feed, the Metric and the Workspace, and when the Feed stops being one of the Metric's
-- Submitters (a trigger on tokens, since a Submitter is removed from more than one place).
create table feed_metric_figures (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  feed_id text not null references feeds(person_id) on delete cascade,
  metric_id int not null references metrics(id) on delete cascade,
  figure text not null check (figure ~ '^[a-z0-9:=._-]{1,80}$'),
  updated_at timestamptz not null default now(),
  primary key (feed_id, metric_id)
);
create index feed_metric_figures_workspace on feed_metric_figures (workspace_id);
alter table feed_metric_figures enable row level security;
revoke all on table feed_metric_figures from public, anon, authenticated;
select attach_demo_guard('feed_metric_figures');
insert into demo_closed_tables (table_name, reason) values
  ('feed_metric_figures', 'The demo lets nobody add a Feed, so no Feed has a figure there (spec 0130).')
on conflict (table_name) do nothing;
insert into person_references (table_name, column_name, treatment, erasing) values
  ('feed_metric_figures', 'feed_id', 'erased', 'row')
on conflict (table_name, column_name) do nothing;

-- A Feed that leaves a Metric's Who submits takes its figure with it, whichever way it left (removal, a Metric's Submitters changed, a Feed deleted).
create or replace function feed_figure_follows_submitter() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.stands_in_for is null then
    delete from feed_metric_figures where feed_id = old.submitter_id and metric_id = old.metric_id;
  end if;
  return null;
end $$;
create trigger feed_figure_follows_submitter after delete on tokens for each row execute function feed_figure_follows_submitter();
revoke execute on function feed_figure_follows_submitter() from public, anon, authenticated;
