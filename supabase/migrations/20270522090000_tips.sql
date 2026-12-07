-- Tips by email (spec 0091; GLOSSARY: Tip). What is kept for each person: the yes or no, when and where it was given, and
-- which Tips were sent when. The Tips themselves are code (packages/core/src/tips-list.ts), so only a Tip's short id is
-- stored. Service role only: row level security stays on with no policies.
-- Neither table has a workspace_id (one choice for a person, however many Workspaces), so the demo's two lists, which
-- are for tables that have one, do not take them; the core refuses the demo and its people.
create table tip_choices (
  person_id text primary key references profiles(id) on delete cascade,
  wants boolean not null,
  chosen_at timestamptz not null default now(),
  chosen_where text not null check (chosen_where in ('home', 'settings', 'stop_link'))
);
alter table tip_choices enable row level security;
revoke all on table tip_choices from public, anon, authenticated;

-- One row for each Tip a person was sent: the key refuses the same Tip twice, whatever runs at once.
create table tips_sent (
  person_id text not null references profiles(id) on delete cascade,
  tip text not null check (tip ~ '^[a-z-]{1,40}$'),
  sent_at timestamptz not null default now(),
  primary key (person_id, tip)
);
alter table tips_sent enable row level security;
revoke all on table tips_sent from public, anon, authenticated;

-- Erasing a person removes all of it (spec 0071).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('tip_choices', 'person_id', 'erased', 'row'),
  ('tips_sent', 'person_id', 'erased', 'row');
