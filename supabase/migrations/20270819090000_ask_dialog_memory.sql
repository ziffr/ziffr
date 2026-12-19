-- Ask Ziffr's dialog, ticket 1 (spec 0128; GLOSSARY: Chat Memory, Ask Ziffr, Model Key): what a conversation remembers, and the two
-- Workspace settings that tune it. Adds only.
--   ask_dialog_turns      the last 10 turns of one person in one chat app and Workspace: the question and Ziffr's final answer, sealed with
--                         the Workspace Key. Written and read by the core with the service role only: Row Level Security is on with no
--                         policy and no browser role has a grant. Never a tool result, never a value beyond the answer's own words.
--   workspace_model_keys  ask_memory (how long: off, 1h, 24h, 7d), ask_quality (fast, better; the core picks a model id from a constant,
--                         never from here) and the acknowledgement of the new notice, empty for old keys: until an Owner or Admin has
--                         saved the Memory setting once, the dialog stores and sends nothing (Memory Off in effect).
alter table workspace_model_keys
  add column ask_memory text not null default '24h' check (ask_memory in ('off', '1h', '24h', '7d')),
  add column ask_quality text not null default 'fast' check (ask_quality in ('fast', 'better')),
  add column ask_memory_ack_at timestamptz,
  add column ask_memory_ack_by text references profiles(id) on delete set null;

create table ask_dialog_turns (
  -- Made by the core before the row is written: the words are sealed for it.
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  app text not null check (app in ('slack', 'telegram', 'teams', 'whatsapp')),
  created_at timestamptz not null default now(),
  delete_after timestamptz not null,
  -- Sealed: JSON of the question (cut to 300 characters), the answer as sent and the ids of the Metrics any tool returned in that turn.
  words text not null check (octet_length(words) <= 20000)
);
create index ask_dialog_turns_person on ask_dialog_turns (workspace_id, person_id, app, created_at desc);
create index ask_dialog_turns_due on ask_dialog_turns (delete_after);
alter table ask_dialog_turns enable row level security;
revoke all on table ask_dialog_turns from public, anon, authenticated;
select attach_demo_guard('ask_dialog_turns');
-- A Showcase or Practice Workspace reaches no provider: nothing is remembered there.
create trigger practice_refuses before insert or update on ask_dialog_turns for each row execute function practice_refuses();
insert into demo_closed_tables (table_name, reason) values
  ('ask_dialog_turns', 'The demo asks no questions with a Model Key, so nothing is remembered (spec 0128).')
on conflict (table_name) do nothing;
-- Erasing a person (spec 0071) deletes their turns; who acknowledged the notice stays as a record.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('ask_dialog_turns', 'person_id', 'erased', 'row'),
  ('workspace_model_keys', 'ask_memory_ack_by', 'kept', null);

-- Remembers one turn and keeps only the newest 10 of that person, app and Workspace, in one statement under one lock per person, so two
-- turns at the same moment cannot leave eleven.
create function ask_dialog_push(p_id uuid, p_workspace uuid, p_person text, p_app text, p_words text, p_delete_after timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ask_dialog:' || p_workspace::text || ':' || p_person || ':' || p_app, 0));
  insert into ask_dialog_turns (id, workspace_id, person_id, app, words, delete_after) values (p_id, p_workspace, p_person, p_app, p_words, p_delete_after);
  delete from ask_dialog_turns where id in (
    select id from ask_dialog_turns where workspace_id = p_workspace and person_id = p_person and app = p_app
    order by created_at desc, id desc offset 10);
end $$;
revoke all on function ask_dialog_push(uuid, uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function ask_dialog_push(uuid, uuid, text, text, text, timestamptz) to service_role;

-- The sweep: deletes what is past its day, every turn of a Workspace whose Memory is Off (or that has no key, or no acknowledgement), and
-- every turn older than the Workspace's current time, so shortening the time deletes at the next run. Answers how many went.
create function ask_dialog_sweep() returns bigint
language plpgsql security definer set search_path = public as $$
declare
  n bigint;
begin
  with gone as (
    delete from ask_dialog_turns t
    where t.delete_after < now()
       or not exists (select 1 from workspace_model_keys k where k.workspace_id = t.workspace_id and k.ask_memory <> 'off' and k.ask_memory_ack_at is not null)
       or t.created_at < now() - (select case k.ask_memory when '1h' then interval '1 hour' when '24h' then interval '24 hours' else interval '7 days' end
                                  from workspace_model_keys k where k.workspace_id = t.workspace_id)
    returning 1)
  select count(*) into n from gone;
  return n;
end $$;
revoke all on function ask_dialog_sweep() from public, anon, authenticated;
grant execute on function ask_dialog_sweep() to service_role;

-- Sealing and its counts learn the new table: both functions as they were (20270814090000), with ask_dialog_turns added.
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
    -- Ask Ziffr's dialog (spec 0128): the words of a remembered turn.
    when 'ask_dialog_turns' then key := 'id'; cols := array['words']; scope := 'workspace_id = $1';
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
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records', 'own_powerpoints', 'workspace_model_keys', 'ask_log', 'chat_proposals', 'ask_dialog_turns'] loop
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
