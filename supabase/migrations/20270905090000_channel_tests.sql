-- Channel Tests (spec 0129; GLOSSARY: Channel Test). A person sends themself a short test on one channel and is asked to reply; the
-- reply makes the channel's row show a check mark. One row per test: who, which channel, the Test Message Delivery, and how it ended.
-- No address, no text and no token is kept here (an email's reply address stays on its Delivery like every email Delivery's). Read and
-- written by the core with the service role only: Row Level Security is on and no browser role has a grant. Adds only.
create table channel_tests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  channel text not null check (channel in ('email', 'slack', 'telegram', 'teams', 'whatsapp')),
  -- The Delivery that carries the test; set once it is made (the row comes first so that an email, sent at once, finds it).
  delivery_id bigint references deliveries(id) on delete set null,
  state text not null default 'waiting' check (state in ('waiting', 'works', 'wrong_sender', 'unverified', 'expired', 'replaced')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  replied_at timestamptz
);
create index channel_tests_person on channel_tests (workspace_id, person_id, channel, created_at desc);
-- One open test per person, Workspace and channel: a new one ends the older one first (the core does that before it writes).
create unique index channel_tests_one_waiting on channel_tests (workspace_id, person_id, channel) where state in ('waiting', 'wrong_sender', 'unverified');
alter table channel_tests enable row level security;
revoke all on table channel_tests from public, anon, authenticated;
select attach_demo_guard('channel_tests');
insert into demo_closed_tables (table_name, reason) values
  ('channel_tests', 'The demo sends no Channel Tests: a test is a message to the person themself, and the demo has no channels (spec 0129).')
on conflict (table_name) do nothing;
-- Erasing a person (spec 0071) deletes their rows.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('channel_tests', 'person_id', 'erased', 'row');
-- A Showcase Workspace sends nothing outside (spec 0098), so no test is made in one.
create trigger showcase_refuses before insert or update of workspace_id on channel_tests for each row execute function showcase_refuses();
