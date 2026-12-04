-- A reminder for the Owner of a Release List (spec 0081; GLOSSARY: Release Reminder). An Owner may ask to be reminded, every week, month, quarter, half year or year, to publish a Release; the reminder goes to that Owner only, publishes nothing and tells no Recipient (decision 10 stays:
-- nothing reaches a Recipient until the Owner publishes with a reason). `remind_every` is the cadence (null: off, the default);
-- `remind_from` is the day it was switched on, so a period whose day had passed before that never sends one. Neither is a person column.
alter table release_lists add column remind_every text check (remind_every in ('week', 'month', 'quarter', 'half', 'year'));
-- Working days after the period ends on which it is due: 0 is the first day after the period ends; 3 is the default. A weekly reminder is held to 0 to 4 by the core, so it falls inside the next week.
alter table release_lists add column remind_after_days smallint not null default 3 check (remind_after_days between 0 and 20);
alter table release_lists add column remind_from date;

-- What became of each reminder: one row per list, cadence and period, so a second clock tick or a retry sends nothing again.
-- The cadence is part of the key: rows written under an earlier cadence (monthly, then quarterly) never count as handled for the new one.
-- 'skipped': nothing had new values since the last Release; 'sending' is the claim, made before anything is sent; 'sent'.
create table release_list_reminders (
  list_id uuid not null references release_lists(id) on delete cascade,
  remind_every text not null check (remind_every in ('week', 'month', 'quarter', 'half', 'year')),
  period_start date not null,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  state text not null check (state in ('sending', 'sent', 'skipped')),
  created_at timestamptz not null default now(),
  primary key (list_id, remind_every, period_start)
);
create index release_list_reminders_workspace on release_list_reminders (workspace_id);
alter table release_list_reminders enable row level security;
revoke all on table release_list_reminders from public, anon, authenticated;
select attach_demo_guard('release_list_reminders');

insert into demo_closed_tables (table_name, reason) values
  ('release_list_reminders', 'Release Lists are for a real Owner and their Recipients; the demo has none (spec 0081).')
on conflict (table_name) do nothing;
