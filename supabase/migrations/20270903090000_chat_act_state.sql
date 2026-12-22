-- Acting on what is waiting from chat (GLOSSARY: Ask Ziffr, Chat Connection, Approval, Task, Question): what a person needs between two
-- chat messages, kept on the server so that nothing they type has to hold an id or a code. Adds only.
-- kind 'list': the numbered "waiting" list as it was shown to this person in this chat app (the Action id behind each number), so a number
-- names the item that was shown even when the list has changed since. Lives 30 minutes.
-- kind 'confirm': the one change asked for ("approve 1", "send back 2 <words>") and the hash of what was shown for it; a plain "yes" in the
-- same app confirms it only while the value is still the one shown. Lives 10 minutes.
-- The words are sealed with the Workspace Key by the core; the row is deleted a day after it was made. Written and read by the core with the
-- service role only: Row Level Security is on and no browser role has a grant. Nothing is changed by a row itself; the core's own checks
-- (assignee, asker, Approver, never one's own value) run again when the yes is read.
create table chat_act_state (
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  app text not null check (app in ('slack', 'telegram', 'teams', 'whatsapp')),
  kind text not null check (kind in ('list', 'confirm')),
  -- Sealed: the list's items (number, Action id, kind) or the one change (Action id, verb, the person's words).
  args text not null check (octet_length(args) <= 20000),
  -- A confirm only: a hash of what was shown (Metric, period, value, sender, reasons, words); null for a list.
  shown_hash text check (shown_hash is null or length(shown_hash) = 32),
  state text not null default 'open' check (state in ('open', 'used', 'ended')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 minutes',
  delete_after timestamptz not null default now() + interval '1 day'
);
create index chat_act_state_person on chat_act_state (person_id, app, created_at desc);
create index chat_act_state_delete on chat_act_state (delete_after);
-- One waiting list and one waiting confirm per person and chat app: a new one ends the older one first (the core does that before it writes).
create unique index chat_act_state_one_open on chat_act_state (person_id, app, kind) where state = 'open';
alter table chat_act_state enable row level security;
revoke all on table chat_act_state from public, anon, authenticated;
select attach_demo_guard('chat_act_state');
insert into demo_closed_tables (table_name, reason) values
  ('chat_act_state', 'The demo has no chat connection, so nobody acts on a waiting list from chat there (spec 0119).')
on conflict (table_name) do nothing;
-- Erasing a person (spec 0071) deletes their rows; the table is left out of an export on purpose: minutes of sealed words, then a day.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('chat_act_state', 'person_id', 'erased', 'row');

-- Retention: the same job as the Chat Proposals deletes rows past their day (function as it was in 20270831090100, with one more delete).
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
  delete from chat_act_state where delete_after < now();
  return jsonb_build_object('ended', v_ended, 'deleted', v_deleted);
end $$;
revoke all on function chat_proposals_expire() from public, anon, authenticated;
grant execute on function chat_proposals_expire() to service_role;
