-- Value Notes and Threads on an Offered Metric (spec 0100, issue #2524; GLOSSARY: Value Note, Thread, Offered Metric).
--
-- Why a table of its own: value_notes and actions point at metrics(id) and their readers take the Metric's Owner and Workspace
-- from it. An Offered Metric is a Metric of ANOTHER Workspace, so a row there would put the target's words next to the source's
-- Metric (its Owner would take part in the Thread, its deletion would take them away). This table belongs to the TARGET Workspace
-- alone: `source_metric_id` is only a number, with no foreign key, so no read or deletion of the source touches it.
-- An entry is one of three kinds: a Value Note on a period ('note'), the first words of a Thread on the Metric ('thread'), or a
-- reply to that ('reply', with `parent_id`). Service role only: RLS on, nothing granted. The core shows an entry only to a
-- non-Guest member of this Workspace who reads the Offered Metric now; after the Offer ends the rows stay and are hidden.
create table offered_notes (
  id bigserial primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  source_metric_id integer not null,
  kind text not null check (kind in ('note', 'thread', 'reply')),
  -- The period a Value Note is about; a Thread may name one.
  period_start date,
  parent_id bigint references offered_notes(id) on delete cascade,
  words text not null check (char_length(words) between 1 and 2000),
  author_id text not null references profiles(id),
  created_at timestamptz not null default now(),
  check ((kind = 'reply') = (parent_id is not null)),
  check (kind <> 'note' or period_start is not null)
);
create index on offered_notes (workspace_id, source_metric_id, created_at);
create index on offered_notes (parent_id) where parent_id is not null;
alter table offered_notes enable row level security;
revoke all on table offered_notes from public, anon, authenticated;
select attach_demo_guard('offered_notes');
insert into demo_closed_tables (table_name, reason) values
  ('offered_notes', 'The demo takes no part in an Offer (spec 0088), so no note or Thread can be about an Offered Metric.')
on conflict (table_name) do nothing;
insert into person_references (table_name, column_name, treatment, erasing) values
  ('offered_notes', 'author_id', 'kept', null)
on conflict (table_name, column_name) do nothing;
