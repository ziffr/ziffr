-- Earlier answers on the Analyze page (GLOSSARY: Analyze, Earlier answers; spec 0153). A row is a question a person asked: which
-- question, about which Metric ids, with which settings. NEVER a result: opening it works the answer out again through the same
-- checks, so a Metric the person has lost shows nothing. Personal: it goes with the person (erase), the membership and the Workspace.
-- Service role only: RLS on, nothing granted.
create table analysis_answers (
  id bigint generated always as identity primary key,
  user_id text not null references profiles(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  question text not null check (length(question) <= 60),
  metric_ids integer[] not null check (cardinality(metric_ids) between 1 and 13),
  slots jsonb not null default '{}'::jsonb check (pg_column_size(slots) <= 2000),
  settings jsonb not null default '{}'::jsonb check (pg_column_size(settings) <= 1000),
  asked_at timestamptz not null default now(),
  unique (user_id, workspace_id, question, metric_ids)
);
create index on analysis_answers (user_id, workspace_id, asked_at desc);
create index on analysis_answers (workspace_id);
alter table analysis_answers enable row level security;
revoke all on table analysis_answers from public, anon, authenticated;

insert into demo_closed_tables (table_name, reason) values
  ('analysis_answers', 'The demo keeps earlier answers in the page only, never in the database (spec 0153).')
on conflict (table_name) do nothing;
insert into person_references (table_name, column_name, treatment, erasing) values
  ('analysis_answers', 'user_id', 'erased', 'row')
on conflict (table_name, column_name) do nothing;
select attach_demo_guard('analysis_answers');

-- A person who leaves the Workspace (or is removed from it) takes their earlier answers with them.
create function analysis_answers_leaves() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from analysis_answers where workspace_id = old.workspace_id and user_id = old.user_id;
  return old;
end $$;
revoke execute on function analysis_answers_leaves() from public, anon, authenticated;
create trigger analysis_answers_leaves after delete on memberships
  for each row execute function analysis_answers_leaves();
