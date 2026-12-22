-- Asking a person by typing in chat (spec 0123, "ask a person"; GLOSSARY: Question, Task, Ask Ziffr, Chat Connection): the one draft a
-- person has waiting between "ask Anna why cost went up" and "yes send 48213", or between a numbered choice and the pick. Adds only.
-- The words are sealed with the Workspace Key by the core (a draft that no longer opens reads as ended); the row lives ten minutes to be
-- confirmed and is deleted a day later. Written and read by the core with the service role only: Row Level Security is on, no browser role has
-- a grant. A made-up person or a Practice Workspace is not refused here: the draft is the person's own words and nothing is sent until they say yes.
create table chat_ask_drafts (
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  app text not null check (app in ('slack', 'telegram', 'teams', 'whatsapp')),
  -- "pick": a numbered choice (which person, which Metric) is waiting; "confirm": the summary was shown and "yes send <code>" is waited for.
  stage text not null check (stage in ('pick', 'confirm')),
  -- The number the person sends back to say yes, taken from the id; null while a choice is waiting.
  code integer check (code is null or code between 10000 and 99999),
  -- Sealed: what is to be sent (the person, the Metric, the period, the words) or what the choice is between.
  -- The person being asked, once known (also inside the sealed words): lets erasing that person delete the draft.
  asked_id text references profiles(id) on delete cascade,
  args text not null check (octet_length(args) <= 20000),
  state text not null default 'open' check (state in ('open', 'sent', 'ended')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  delete_after timestamptz not null default now() + interval '1 day'
);
create index chat_ask_drafts_person on chat_ask_drafts (person_id, created_at desc);
create index chat_ask_drafts_delete on chat_ask_drafts (delete_after);
-- One waiting draft per person: a new one ends the older one first (the core does that in one statement before it writes).
create unique index chat_ask_drafts_one_open on chat_ask_drafts (person_id) where state = 'open';
alter table chat_ask_drafts enable row level security;
revoke all on table chat_ask_drafts from public, anon, authenticated;
select attach_demo_guard('chat_ask_drafts');
insert into demo_closed_tables (table_name, reason) values
  ('chat_ask_drafts', 'The demo has no chat connection, so nobody types a request to ask a person there (spec 0123).')
on conflict (table_name) do nothing;
-- Erasing a person (spec 0071) deletes their drafts; the table is left out of an export on purpose: ten minutes of sealed words, then a day.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('chat_ask_drafts', 'person_id', 'erased', 'row');
insert into person_references (table_name, column_name, treatment, erasing) values
  ('chat_ask_drafts', 'asked_id', 'erased', 'row');

-- Retention: the same job as the Chat Proposals deletes drafts past their day (function as it was in 20270814090000, with one more delete).
create or replace function chat_proposals_expire() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_ended jsonb := '[]'::jsonb;
  v_deleted integer;
begin
  for r in select id, workspace_id, person_id, kind, state from chat_proposals where state in ('open', 'preparing') and expires_at <= now() order by expires_at for update skip locked loop
    perform chat_proposal_give_back(r.id);
    update chat_proposals set state = case when r.state = 'open' then 'expired' else 'not_shown' end, decided_at = now() where id = r.id;
    v_ended := v_ended || jsonb_build_object('id', r.id, 'workspace_id', r.workspace_id, 'person_id', r.person_id, 'kind', r.kind, 'was', r.state);
  end loop;
  update chat_proposals set state = 'failed', decided_at = now() where state = 'running' and expires_at <= now() - interval '1 hour';
  delete from chat_proposals where delete_after < now() and state in ('confirmed', 'declined', 'expired', 'replaced', 'refused', 'not_shown', 'failed');
  get diagnostics v_deleted = row_count;
  delete from chat_ask_drafts where delete_after < now();
  return jsonb_build_object('ended', v_ended, 'deleted', v_deleted);
end $$;
revoke all on function chat_proposals_expire() from public, anon, authenticated;
grant execute on function chat_proposals_expire() to service_role;
