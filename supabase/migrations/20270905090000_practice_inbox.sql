-- The Inbox of a Practice Workspace (GLOSSARY: Inbox; spec 0129): every message a Practice Workspace would send comes to one place that only
-- its person sees, as email or as chat, and they answer from there. Nothing leaves Ziffr. Adds only; the old practice_ways tables stay,
-- unused. No demo rows are touched.
-- thread_key groups a conversation: an email's is its Delivery id, a chat's is 'chat'. delivery_id is set for a copy of a Delivery and is unique,
-- so one Delivery is copied once. content is sealed with the Workspace Key by the core (subject and body); the row is read and written by the core
-- with the service role only. direction 'in' arrived for the person, 'out' is what they wrote.
create table practice_inbox (
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  channel text not null check (channel in ('email', 'chat')),
  direction text not null check (direction in ('in', 'out')),
  thread_key text not null check (length(thread_key) <= 64),
  delivery_id bigint references deliveries(id) on delete set null,
  content text not null check (octet_length(content) <= 40000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create unique index practice_inbox_one_copy on practice_inbox (delivery_id) where delivery_id is not null;
create index practice_inbox_person on practice_inbox (workspace_id, person_id, channel, created_at desc);
alter table practice_inbox enable row level security;
revoke all on table practice_inbox from public, anon, authenticated;
select attach_demo_guard('practice_inbox');
insert into demo_closed_tables (table_name, reason) values
  ('practice_inbox', 'The demo is no Practice Workspace, so it has no Inbox (spec 0129).')
on conflict (table_name) do nothing;
insert into person_references (table_name, column_name, treatment, erasing) values
  ('practice_inbox', 'person_id', 'erased', 'row');

-- A Practice Workspace keeps the newest 500 items: older ones go as new ones come.
create or replace function practice_inbox_trim() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from practice_inbox where workspace_id = new.workspace_id and id in (
    select id from practice_inbox where workspace_id = new.workspace_id order by created_at desc, id desc offset 500);
  return null;
end $$;
create trigger practice_inbox_trim after insert on practice_inbox for each row execute function practice_inbox_trim();
revoke execute on function practice_inbox_trim() from public, anon, authenticated;

-- What a Practice Workspace may hold now: no way out and no chat link of its own. A message to the person themself is a row in the Inbox
-- (never sent), and Links they made stay. Webhooks are no longer allowed: nothing is sent from here.
create or replace function practice_allows(p_table text, p_row jsonb) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when p_table = 'view_links' then p_row->>'created_by' = w.practice_for
      when p_table = 'calendar_links' then p_row->>'person_id' = w.practice_for
      when p_table = 'spreadsheet_links' then p_row->>'person_id' = w.practice_for
      -- A message for the person themself, whatever its connector, only as kept in the Outbox: the core shows it in their Inbox. One
      -- that is queued is turned into this by practice_holds_delivery, and none is ever sending or sent.
      when p_table = 'deliveries' then p_row->>'recipient_id' = w.practice_for and p_row->>'mail_state' = 'outbox'
      when p_table = 'practice_inbox' then p_row->>'person_id' = w.practice_for
      else false
    end
    from workspaces w
    where w.id = (p_row->>'workspace_id')::uuid and w.practice_for is not null
  ), false)
$$;
