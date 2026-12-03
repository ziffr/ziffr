-- Deleting your account, the request (spec 0071 ticket 2; GLOSSARY: Deleted person). One row per person who asked: first
-- with the hash of the code emailed to them, then, once they typed it, the day the deletion may run. Nothing here is
-- free text. The job that runs it, and the emails around it, are later tickets; this only keeps what was asked.
-- `path` is how the core decided when they confirmed ('now': no shared Workspace; 'later': seven days). The core decides
-- again when it runs. Service role only: row level security stays on with no policies.
create table account_deletions (
  person_id text primary key references profiles(id) on delete cascade,
  asked_at timestamptz not null default now(),
  code_hash text not null check (char_length(code_hash) = 64),
  code_expires_at timestamptz not null,
  tries int not null default 0 check (tries >= 0),
  path text check (path in ('now', 'later')),
  confirmed_at timestamptz,
  run_at timestamptz,
  check ((path is null) = (confirmed_at is null) and (path is null) = (run_at is null))
);
alter table account_deletions enable row level security;
revoke all on table account_deletions from public, anon, authenticated;
-- No workspace_id, so the demo guard (which looks at tables that have one) does not apply; the core refuses the demo.
-- A request goes with the person: erasing them deletes the row.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('account_deletions', 'person_id', 'erased', 'row');
