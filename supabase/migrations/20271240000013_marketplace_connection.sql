-- The Marketplace connection's own state (spec 0070; GLOSSARY: Marketplace, Installation ID): one row, read and written only by
-- the core (service role): row level security is on with no policy, so the browser roles see nothing. No workspace_id, so no
-- demo guard, and it refers to no person.

create table marketplace_connection (
  singleton boolean primary key default true check (singleton),
  -- When the set-up step was finished, or, on an Installation in use before this file, when this file ran. No daily message before.
  setup_finished_at timestamptz,
  -- When an Installation Admin was told about the connection (the set-up step, or the notice once); it holds nothing back.
  notice_seen_at timestamptz,
  -- The daily message: the last try claims the day, so two runs at once send one and a failure waits for the next day.
  tried_at timestamptz not null default 'epoch',
  sent_at timestamptz,
  sent_text text check (length(sent_text) <= 256),
  answered_at timestamptz,
  failed_at timestamptz,
  failure text check (length(failure) <= 200)
);
alter table marketplace_connection enable row level security;
revoke all on table marketplace_connection from public, anon, authenticated;

insert into marketplace_connection (singleton, setup_finished_at)
  values (true, case when exists (select 1 from workspaces where id::text not like 'd3e00000-%') then now() end)
  on conflict do nothing;
