-- Chat Proposals (spec 0123, ticket 2; GLOSSARY: Chat Proposal): a change Ask Ziffr has prepared for one person to confirm in a chat app.
-- The row says whom it is for, in which conversation and on which message the buttons sit, what exactly it will do (sealed with the Workspace
-- Key, written once) and how far it has got. It moves forward only, by the functions below; the model never touches it. Add-only.
-- Written and read by the server's own functions only: row level security is on and no browser role has a grant, as for ask_log.
alter table ask_usage_days
  add column proposals integer not null default 0 check (proposals >= 0),
  add column declined integer not null default 0 check (declined >= 0),
  add column writes integer not null default 0 check (writes >= 0);

create table chat_proposals (
  -- Made by the core before the row is written: args and before are sealed for it. Random, so a button that carries it cannot be guessed.
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  app text not null check (app in ('slack', 'telegram', 'teams', 'whatsapp')),
  conversation_id text not null check (char_length(conversation_id) between 1 and 200),
  -- The message that holds the buttons; null until the send is done, then set exactly once (the guard trigger).
  message_id text check (message_id is null or char_length(message_id) between 1 and 200),
  -- The person's own message that led to it (an id, never its words).
  source_message_id text not null check (char_length(source_message_id) between 1 and 200),
  kind text not null check (kind in ('record_values', 'undo_value')),
  -- Sealed: the exact typed arguments, and the state the summary showed. They hold the person's numbers.
  args text not null check (octet_length(args) <= 40000),
  "before" text not null check (octet_length("before") <= 40000),
  -- A keyed hash of kind and args, never shown: at confirmation the opened args are hashed again and compared.
  args_hash text not null check (char_length(args_hash) between 1 and 200),
  state text not null default 'preparing' check (state in ('preparing', 'open', 'running', 'confirmed', 'declined', 'expired', 'replaced', 'refused', 'not_shown', 'failed')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  decided_at timestamptz,
  decided_event_id text check (decided_event_id is null or char_length(decided_event_id) <= 200),
  -- The core's answer in counts and ids, no values in clear.
  result jsonb check (result is null or octet_length(result::text) <= 4000),
  -- What this proposal holds against the daily write cap (values), on which day and row of ask_usage_days; given back when it ends unrun.
  provider text not null default 'anthropic' check (provider in ('anthropic')),
  reserved_day date not null,
  reserved_values integer not null default 0 check (reserved_values between 0 and 10),
  -- Decided rows live 30 days at most.
  delete_after timestamptz not null default now() + interval '30 days'
);
create index chat_proposals_person on chat_proposals (person_id, state);
create index chat_proposals_due on chat_proposals (state, expires_at);
create index chat_proposals_delete on chat_proposals (delete_after);
-- One open proposal per person (a new one replaces the old), and one proposal per message that holds buttons.
create unique index chat_proposals_one_open on chat_proposals (person_id) where state = 'open';
create unique index chat_proposals_one_message on chat_proposals (app, conversation_id, message_id) where message_id is not null;
alter table chat_proposals enable row level security;
revoke all on table chat_proposals from public, anon, authenticated;
select attach_demo_guard('chat_proposals');
-- A Showcase or Practice Workspace reaches no provider and has no model proposals.
create trigger practice_refuses before insert or update on chat_proposals for each row execute function practice_refuses();
insert into demo_closed_tables (table_name, reason) values
  ('chat_proposals', 'The demo asks no questions with a Model Key, so nothing is proposed (spec 0123).')
on conflict (table_name) do nothing;
-- Erasing a person (spec 0071) deletes their rows. The table is left out of a Workspace Export and of the personal-data download on
-- purpose: its rows live 30 days at most, hold no message text and their numbers are sealed; the values they led to are in the Metric's history.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('chat_proposals', 'person_id', 'erased', 'row');

-- What a proposal says is written once: this refuses an update of it, lets the message id change exactly once (from null, while it goes
-- from preparing to open), and lets the state move forward only along the arrows below. A decided row changes in nothing but the give-back
-- of what it held against the cap and the shortening of its 30 days.
create function chat_proposals_guard() returns trigger language plpgsql as $$
declare
  v_terminal text[] := array['confirmed', 'declined', 'expired', 'replaced', 'refused', 'not_shown', 'failed'];
begin
  if new.id <> old.id or new.workspace_id <> old.workspace_id or new.person_id <> old.person_id or new.app <> old.app
     or new.conversation_id <> old.conversation_id or new.source_message_id <> old.source_message_id or new.kind <> old.kind
     or new.args <> old.args or new."before" <> old."before" or new.args_hash <> old.args_hash
     or new.created_at <> old.created_at or new.provider <> old.provider or new.reserved_day <> old.reserved_day then
    raise exception 'A Chat Proposal says what it said when it was made.';
  end if;
  -- The 30 days may be shortened (a decided row is cleared sooner), never extended.
  if new.delete_after > old.delete_after then raise exception 'A Chat Proposal is not kept longer.'; end if;
  if new.reserved_values > old.reserved_values then raise exception 'A Chat Proposal cannot hold more than it reserved.'; end if;
  if old.state = any (v_terminal) then
    if (to_jsonb(new) - 'reserved_values' - 'delete_after') is distinct from (to_jsonb(old) - 'reserved_values' - 'delete_after') then raise exception 'A decided Chat Proposal does not change.'; end if;
    return new;
  end if;
  if old.message_id is not null and new.message_id is distinct from old.message_id then raise exception 'The message of a Chat Proposal is set once.'; end if;
  if old.message_id is null and new.message_id is not null and not (old.state = 'preparing' and new.state = 'open') then
    raise exception 'The message of a Chat Proposal is set when it is shown.';
  end if;
  -- It may be shortened (and is set again, to ten minutes from now, when it is shown); never made longer otherwise.
  if new.expires_at > old.expires_at and not (old.state = 'preparing' and new.state = 'open') then raise exception 'A Chat Proposal does not last longer.'; end if;
  if new.result is distinct from old.result and old.result is not null then raise exception 'The result of a Chat Proposal is set once.'; end if;
  if new.state <> old.state and not (
       (old.state = 'preparing' and new.state in ('open', 'not_shown', 'expired'))
    or (old.state = 'open' and new.state in ('running', 'declined', 'expired', 'replaced', 'refused'))
    or (old.state = 'running' and new.state in ('confirmed', 'refused', 'failed'))) then
    raise exception 'A Chat Proposal does not go from % to %.', old.state, new.state;
  end if;
  if new.state = 'open' and old.state = 'open' and new.message_id is distinct from old.message_id then raise exception 'The message of a Chat Proposal is set once.'; end if;
  return new;
end $$;
create trigger chat_proposals_guard before update on chat_proposals for each row execute function chat_proposals_guard();

-- Gives back what a proposal that did not run held against the daily write cap (the proposal count stays: it was made).
create function chat_proposal_give_back(p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare
  r chat_proposals%rowtype;
begin
  select * into r from chat_proposals where id = p_id;
  if found and r.reserved_values > 0 then
    update ask_usage_days set writes = greatest(writes - r.reserved_values, 0)
      where workspace_id = r.workspace_id and person_id = r.person_id and day = r.reserved_day and provider = r.provider;
    update chat_proposals set reserved_values = 0 where id = p_id;
  end if;
end $$;
revoke all on function chat_proposal_give_back(uuid) from public, anon, authenticated, service_role;

-- Makes a proposal in state "preparing" and counts it, with its values against the daily write cap, in one statement under one lock: two
-- proposals at the same moment cannot both take the last place. Answers "ok" or the cap that is reached.
create function chat_proposal_create(p_id uuid, p_workspace uuid, p_person text, p_app text, p_conversation text, p_source text, p_kind text,
  p_args text, p_before text, p_args_hash text, p_values integer, p_day date, p_provider text,
  p_cap_person_proposals integer, p_cap_workspace_proposals integer, p_cap_person_writes integer, p_cap_workspace_writes integer) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_mine_p bigint; v_all_p bigint; v_mine_w bigint; v_all_w bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('ask:' || p_workspace::text || ':' || p_day::text, 0));
  select coalesce(sum(proposals) filter (where person_id = p_person), 0), coalesce(sum(proposals), 0),
         coalesce(sum(writes) filter (where person_id = p_person), 0), coalesce(sum(writes), 0)
    into v_mine_p, v_all_p, v_mine_w, v_all_w from ask_usage_days where workspace_id = p_workspace and day = p_day;
  if v_mine_p >= p_cap_person_proposals then return 'person_proposals'; end if;
  if v_all_p >= p_cap_workspace_proposals then return 'workspace_proposals'; end if;
  if v_mine_w + p_values > p_cap_person_writes then return 'person_writes'; end if;
  if v_all_w + p_values > p_cap_workspace_writes then return 'workspace_writes'; end if;
  insert into ask_usage_days (workspace_id, person_id, day, provider, proposals, writes) values (p_workspace, p_person, p_day, p_provider, 1, p_values)
    on conflict (workspace_id, person_id, day, provider) do update set proposals = ask_usage_days.proposals + 1, writes = ask_usage_days.writes + p_values;
  insert into chat_proposals (id, workspace_id, person_id, app, conversation_id, source_message_id, kind, args, "before", args_hash, provider, reserved_day, reserved_values)
    values (p_id, p_workspace, p_person, p_app, p_conversation, p_source, p_kind, p_args, p_before, p_args_hash, p_provider, p_day, p_values);
  return 'ok';
end $$;
revoke all on function chat_proposal_create(uuid, uuid, text, text, text, text, text, text, text, text, integer, date, text, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function chat_proposal_create(uuid, uuid, text, text, text, text, text, text, text, text, integer, date, text, integer, integer, integer, integer) to service_role;

-- The summary was sent: records its message id (once) and makes the proposal open for ten minutes; any older open one of the person
-- becomes "replaced" in the same transaction. Answers the ids it replaced, or null where this one was not "preparing" any more.
create function chat_proposal_open(p_id uuid, p_workspace uuid, p_person text, p_message text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_replaced uuid[] := array[]::uuid[];
  v_old uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('chatprop:' || p_person, 0));
  perform 1 from chat_proposals where id = p_id and workspace_id = p_workspace and person_id = p_person and state = 'preparing' for update;
  if not found then return null; end if;
  for v_old in select id from chat_proposals where person_id = p_person and state = 'open' and id <> p_id for update loop
    perform chat_proposal_give_back(v_old);
    update chat_proposals set state = 'replaced', decided_at = now() where id = v_old;
    v_replaced := v_replaced || v_old;
  end loop;
  update chat_proposals set state = 'open', message_id = p_message, expires_at = now() + interval '10 minutes' where id = p_id;
  return jsonb_build_object('replaced', to_jsonb(v_replaced));
end $$;
revoke all on function chat_proposal_open(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function chat_proposal_open(uuid, uuid, text, text) to service_role;

-- The send failed: the proposal is "not_shown", its reservation is given back, and an older open one is left alone.
create function chat_proposal_not_shown(p_id uuid, p_workspace uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('chatprop:' || p_person, 0));
  perform 1 from chat_proposals where id = p_id and workspace_id = p_workspace and person_id = p_person and state = 'preparing' for update;
  if not found then return false; end if;
  perform chat_proposal_give_back(p_id);
  update chat_proposals set state = 'not_shown', decided_at = now() where id = p_id;
  return true;
end $$;
revoke all on function chat_proposal_not_shown(uuid, uuid, text) from public, anon, authenticated;
grant execute on function chat_proposal_not_shown(uuid, uuid, text) to service_role;

-- Why a press found nothing to do, for the person who may know: only a proposal of this person, in this Workspace, in this conversation,
-- on this message answers; any other press gets "none" and learns nothing, not even that the id exists. A proposal that is open but past its
-- time is ended here too, so a late job cannot let one through. A press that repeats the very event that claimed it while it still runs
-- is a retry: "resume".
create function chat_proposal_why(p_id uuid, p_workspace uuid, p_person text, p_app text, p_conversation text, p_message text, p_event text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r chat_proposals%rowtype;
begin
  select * into r from chat_proposals where id = p_id and workspace_id = p_workspace and person_id = p_person and app = p_app
    and conversation_id = p_conversation and message_id = p_message for update;
  if not found then return jsonb_build_object('outcome', 'none'); end if;
  if r.state = 'open' then
    perform chat_proposal_give_back(r.id);
    update chat_proposals set state = 'expired', decided_at = now() where id = r.id;
    return jsonb_build_object('outcome', 'expired', 'ended_now', true, 'kind', r.kind);
  end if;
  if r.state = 'expired' then return jsonb_build_object('outcome', 'expired'); end if;
  if r.state = 'replaced' then return jsonb_build_object('outcome', 'replaced'); end if;
  if r.state = 'running' and r.result is null and r.decided_event_id is not null and r.decided_event_id = p_event then
    return jsonb_build_object('outcome', 'resume', 'id', r.id, 'kind', r.kind, 'args', r.args, 'before', r."before", 'args_hash', r.args_hash);
  end if;
  if r.state in ('running', 'confirmed', 'declined', 'refused', 'failed') then return jsonb_build_object('outcome', 'done'); end if;
  return jsonb_build_object('outcome', 'none');
end $$;
revoke all on function chat_proposal_why(uuid, uuid, text, text, text, text, text) from public, anon, authenticated, service_role;

-- The press of Yes: ONE conditional update takes the proposal, only if it is open, not past its time and bound to this person, Workspace,
-- app, conversation and message. Answers the sealed args to run, or why not.
create function chat_proposal_claim(p_id uuid, p_workspace uuid, p_person text, p_app text, p_conversation text, p_message text, p_event text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r chat_proposals%rowtype;
begin
  update chat_proposals set state = 'running', decided_event_id = left(p_event, 200)
    where id = p_id and state = 'open' and expires_at > now() and person_id = p_person and workspace_id = p_workspace
      and app = p_app and conversation_id = p_conversation and message_id = p_message
    returning * into r;
  if found then
    return jsonb_build_object('outcome', 'claimed', 'id', r.id, 'kind', r.kind, 'args', r.args, 'before', r."before", 'args_hash', r.args_hash);
  end if;
  return chat_proposal_why(p_id, p_workspace, p_person, p_app, p_conversation, p_message, p_event);
end $$;
revoke all on function chat_proposal_claim(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function chat_proposal_claim(uuid, uuid, text, text, text, text, text) to service_role;

-- The press of No, bound the same way. Answers "declined" or why not (as the claim does).
create function chat_proposal_decline(p_id uuid, p_workspace uuid, p_person text, p_app text, p_conversation text, p_message text, p_event text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r chat_proposals%rowtype;
begin
  update chat_proposals set state = 'declined', decided_at = now(), decided_event_id = left(p_event, 200)
    where id = p_id and state = 'open' and expires_at > now() and person_id = p_person and workspace_id = p_workspace
      and app = p_app and conversation_id = p_conversation and message_id = p_message
    returning * into r;
  if found then
    update ask_usage_days set writes = greatest(writes - r.reserved_values, 0), declined = declined + 1
      where workspace_id = r.workspace_id and person_id = r.person_id and day = r.reserved_day and provider = r.provider;
    update chat_proposals set reserved_values = 0 where id = r.id;
    return jsonb_build_object('outcome', 'declined', 'kind', r.kind);
  end if;
  return chat_proposal_why(p_id, p_workspace, p_person, p_app, p_conversation, p_message, p_event);
end $$;
revoke all on function chat_proposal_decline(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function chat_proposal_decline(uuid, uuid, text, text, text, text, text) to service_role;

-- The end of a claimed proposal: running -> confirmed, refused or failed, with the core's answer in counts and ids. A refusal gives the
-- reservation back; a confirmed or failed one keeps it (the write may have happened).
create function chat_proposal_finish(p_id uuid, p_workspace uuid, p_person text, p_to text, p_result jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_to not in ('confirmed', 'refused', 'failed') then raise exception 'Not an end of a Chat Proposal.'; end if;
  perform 1 from chat_proposals where id = p_id and workspace_id = p_workspace and person_id = p_person and state = 'running' for update;
  if not found then return false; end if;
  if p_to = 'refused' then perform chat_proposal_give_back(p_id); end if;
  update chat_proposals set state = p_to, decided_at = now(), result = p_result where id = p_id;
  return true;
end $$;
revoke all on function chat_proposal_finish(uuid, uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function chat_proposal_finish(uuid, uuid, text, text, jsonb) to service_role;

-- The job: ends the proposals past their time (open ones "expired", unshown ones "not_shown", with their reservation given back), marks a
-- claimed one that never finished within an hour of its time "failed", and deletes decided rows past their 30 days. Answers what it ended
-- (ids, for the Audit Log) and how many it deleted.
create function chat_proposals_expire() returns jsonb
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
  return jsonb_build_object('ended', v_ended, 'deleted', v_deleted);
end $$;
revoke all on function chat_proposals_expire() from public, anon, authenticated;
grant execute on function chat_proposals_expire() to service_role;

-- The sealing job and its counts learn the new table: both functions as they were (20270811090000), with chat_proposals added.
create or replace function seal_table(p_table text, out key text, out cols text[], out ncols text[], out extra text[], out scope text) language plpgsql immutable as $$
begin
  ncols := array[]::text[];
  extra := array[]::text[];
  case p_table
    when 'thread_messages' then key := 'id'; cols := array['body', 'correction_rows']; ncols := array['correction_value']; scope := 'workspace_id = $1';
    when 'actions' then key := 'id'; cols := array['question', 'breakdown_label']; scope := 'workspace_id = $1';
    when 'contacts' then key := 'person_id'; cols := array['email', 'slack_handle', 'phone']; scope := 'workspace_id = $1';
    when 'profiles' then key := 'id'; cols := array['name'];
      scope := 'role = ''Contact'' and (contact_workspace = $1 or (contact_workspace is null and id in (select c.person_id from contacts c where c.workspace_id = $1))) and not exists (select 1 from contacts o where o.person_id = profiles.id and o.workspace_id <> $1)';
    when 'deliveries' then key := 'id'; cols := array['subject', 'body']; scope := 'workspace_id = $1';
    -- A Prompt's text names the Metric it asks about.
    when 'prompts' then key := 'id'; cols := array['text']; scope := 'workspace_id = $1';
    when 'intake_log' then key := 'id'; cols := array['sender', 'raw', 'detail']; scope := 'workspace_id = $1';
    when 'audit_events' then key := 'id'; cols := array['object_name']; scope := 'workspace_id = $1';
    when 'alerts' then key := 'id'; cols := array['level']; scope := 'workspace_id = $1';
    when 'webhooks' then key := 'id'; cols := array['url', 'secret', 'secret_previous']; scope := 'workspace_id = $1';
    when 'webhook_external_ids' then key := 'id'; cols := array['external_id', 'url']; scope := 'workspace_id = $1';
    when 'dashboards' then key := 'id'; cols := array['intro']; scope := 'workspace_id = $1';
    when 'widgets' then key := 'id'; cols := array['title']; scope := 'workspace_id = $1';
    when 'metrics' then key := 'id'; cols := array['description', 'name', 'calculation_note', 'other_names']; ncols := array['target_min', 'target_max', 'allowed_min', 'allowed_max']; scope := 'workspace_id = $1';
    when 'condensed_values' then key := 'id'; cols := array['payload']; scope := 'workspace_id = $1';
    when 'breakdown_rows' then key := 'id'; cols := array['label']; ncols := array['value']; scope := 'workspace_id = $1';
    -- A history entry's label and value are sealed for the row they were copied from (row_id), older entries for their own id.
    when 'breakdown_history' then key := 'id'; cols := array['label']; ncols := array['value']; extra := array['row_id']; scope := 'workspace_id = $1';
    -- An imported value keeps who sent it, and who entered it for them, as sealed names (spec 0040, ticket 9; spec 0046).
    when 'observations' then key := 'id'; cols := array['submitted_by_name', 'entered_by_name']; ncols := array['value', 'original_value']; scope := 'workspace_id = $1';
    -- A history entry's number is sealed for the observation it was a value of.
    when 'observation_history' then key := 'id'; cols := array[]::text[]; ncols := array['value']; extra := array['observation_id']; scope := 'workspace_id = $1';
    when 'series_values' then key := 'id'; cols := array[]::text[]; ncols := array['value']; extra := array['metric_id', 'kind', 'period_start']; scope := 'workspace_id = $1';
    -- A period's note, named by its Metric and period through the generated row_key.
    when 'period_states' then key := 'row_key'; cols := array['note']; scope := 'workspace_id = $1';
    -- A Slack connection's bot token, named by its Workspace, while it is sealed with the Workspace Key; one sealed under its Organisation (spec 0112) or revoked is not listed.
    when 'slack_installations' then key := 'workspace_id'; cols := array['bot_token']; scope := 'workspace_id = $1 and revoked_at is null and token_sealed_by = ''workspace''';
    -- A Tag's name (spec 0038), sealed with its blind index beside it.
    when 'tags' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    -- A Repeat line's name in the record of a Set up (spec 0058).
    when 'pack_setup_lines' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    -- A Value Note's words and the number it was said of (spec 0064).
    when 'value_notes' then key := 'id'; cols := array['words']; ncols := array['said_of']; scope := 'workspace_id = $1';
    -- A Pack Draft's document, as exact text, the Pack's name copied from it, its address on GitHub, and what it keeps
    -- of its publishing (spec 0073).
    when 'pack_drafts' then key := 'id'; cols := array['document', 'name', 'github_address', 'publishing', 'publish_status']; scope := 'workspace_id = $1';
    -- The words a Remembered Choice is for (spec 0077), found by their blind index (`words_index`).
    when 'remembered_choices' then key := 'id'; cols := array['words']; scope := 'workspace_id = $1';
    -- The words of a Kept Message (spec 0077). No blind index: the core compares a person's few rows once opened.
    when 'kept_messages' then key := 'id'; cols := array['words']; scope := 'workspace_id = $1';
    -- Release Lists (spec 0081): a list's name, a Recipient's address, and a Release's words and value, sealed for their row.
    when 'release_lists' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    when 'release_list_recipients' then key := 'id'; cols := array['email']; scope := 'workspace_id = $1';
    when 'releases' then key := 'id'; cols := array['metric_name', 'reason', 'withdrawn_reason']; ncols := array['value']; scope := 'workspace_id = $1';
    -- A Publisher Domain claim (spec 0081): the domain and the challenge to be put in its DNS, sealed for their row.
    when 'publisher_domains' then key := 'id'; cols := array['domain', 'challenge']; scope := 'workspace_id = $1';
    -- A Workspace's WhatsApp connection (spec 0075): the app secret and the token, named by the Workspace like Slack's bot token.
    when 'whatsapp_connections' then key := 'workspace_id'; cols := array['app_secret', 'token']; scope := 'workspace_id = $1 and secrets_sealed_by = ''workspace''';
    -- Who is who in WhatsApp (spec 0075): a person's WhatsApp id and number, and a waiting confirmation's account and digits.
    when 'whatsapp_links' then key := 'id'; cols := array['wa_id', 'phone']; scope := 'workspace_id = $1';
    when 'whatsapp_link_codes' then key := 'code_hash'; cols := array['wa_id', 'phone', 'digits']; scope := 'workspace_id = $1';
    -- A Raw Record's number (spec 0110): sealed for the observation it was converted from (observation_id), else for its own id.
    when 'raw_records' then key := 'id'; cols := array[]::text[]; ncols := array['value']; extra := array['observation_id']; scope := 'workspace_id = $1';
    -- An Own PowerPoint's file name and its bytes (spec 0118), readable by its uploader only.
    when 'own_powerpoints' then key := 'id'; cols := array['name', 'content', 'spots']; scope := 'workspace_id = $1';
    -- Ask Ziffr (spec 0119): a Workspace's Model Key, and the words of each question asked with it (spec 0119, Privacy).
    when 'workspace_model_keys' then key := 'workspace_id'; cols := array['model_key']; scope := 'workspace_id = $1';
    when 'ask_log' then key := 'id'; cols := array['words']; scope := 'workspace_id = $1';
    -- A Chat Proposal (spec 0123): what it will do and the state it showed, sealed for its row.
    when 'chat_proposals' then key := 'id'; cols := array['args', 'before']; scope := 'workspace_id = $1';
    else raise exception 'Not a table with sealed columns: %', p_table;
  end case;
end;
$$;

create or replace function seal_counts(p_workspace uuid, p_current integer)
returns table(table_name text, column_name text, total bigint, plain bigint, old_version bigint)
language plpgsql stable security definer set search_path = public as $$
declare
  tbl text;
  t record;
  c text;
  extra text;
begin
  foreach tbl in array array['thread_messages', 'actions', 'contacts', 'profiles', 'deliveries', 'prompts', 'intake_log', 'audit_events', 'alerts', 'webhooks', 'webhook_external_ids', 'dashboards', 'widgets', 'metrics', 'condensed_values', 'breakdown_rows', 'breakdown_history',
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records', 'own_powerpoints', 'workspace_model_keys', 'ask_log', 'chat_proposals'] loop
    select * into t from seal_table(tbl);
    foreach c in array t.cols loop
      table_name := tbl; column_name := c;
      extra := case
        when tbl = 'breakdown_rows' then ' or (label_index is null or coalesce(blind_index_version(label_index), 0) < $2)'
        when tbl = 'webhook_external_ids' and c = 'external_id' then ' or coalesce(blind_index_version(external_hash), 0) < $2'
        when tbl = 'tags' then ' or coalesce(blind_index_version(name_index), 0) < $2'
        when tbl = 'whatsapp_links' then ' or coalesce(blind_index_version(wa_index), 0) < $2'
        when tbl = 'remembered_choices' then ' or coalesce(blind_index_version(words_index), 0) < $2'
        when tbl = 'contacts' and c = 'email' then ' or (email is not null and coalesce(blind_index_version(email_index), 0) < $2)'
        when tbl = 'contacts' and c = 'slack_handle' then ' or (slack_handle is not null and coalesce(blind_index_version(slack_index), 0) < $2)'
        else '' end;
      -- The index of a value counts with the value: one where there is an index to check, else the value alone.
      execute format(
        'select count(%1$I), count(%1$I) filter (where not sealed_format(%1$I)), count(%1$I) filter (where sealed_version(%1$I) < $2%4$s) from %2$I where %3$s',
        c, tbl, t.scope, extra
      ) into total, plain, old_version using p_workspace, p_current;
      return next;
    end loop;
    foreach c in array t.ncols loop
      table_name := tbl; column_name := c;
      execute format(
        'select count(%1$I) + count(%2$I), count(%1$I), count(%2$I) filter (where sealed_version(%2$I) < $2) from %3$I where %4$s',
        c, c || '_sealed', tbl, t.scope
      ) into total, plain, old_version using p_workspace, p_current;
      return next;
    end loop;
    if tbl = 'audit_events' then
      table_name := tbl; column_name := 'details';
      select count(*), count(*) filter (where not sealed_details(details)),
             count(*) filter (where sealed_details(details) and sealed_version(details ->> 'sealed') < p_current)
        into total, plain, old_version from audit_events where workspace_id = p_workspace;
      return next;
    end if;
  end loop;
end;
$$;
