-- Assistant Proposals (spec 0134, ticket 2, #3597; ADR 0024; GLOSSARY: Assistant Proposal): one exact change an assistant has prepared and
-- the person confirms with a spoken yes. The row says whose it is, which Access Key and connection made it, in which Workspace, what exactly it
-- will do (sealed) and how far it has got. It is moved only by the functions below, each in one transaction. Add-only.
-- Written and read by the server's own functions only: row level security is on and no browser role has a grant.
create table assistant_proposals (
  -- Made by the core before the row is written: args and result are sealed for it. Never the confirm id, which is not stored.
  id uuid primary key,
  -- SHA-256 of the one-time confirm id (128 random bits). The id itself is only ever in the assistant's answer.
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  person_id text not null references profiles(id) on delete cascade,
  access_key_id bigint not null references access_keys(id) on delete cascade,
  -- The assistant connection, if the key belongs to one; an older single key or a program's key has none.
  connection_id uuid,
  -- One confirm id is open per connection: the connection, or the key where there is none.
  slot text generated always as (coalesce(connection_id::text, 'key:' || access_key_id::text)) stored,
  -- Empty for a proposal to make a Workspace.
  workspace_id uuid references workspaces(id) on delete cascade,
  -- What kind of change; the core's handler for it checks and runs it. A set-up round (spec 0135) is one kind, its changes are in args.
  kind text not null check (kind ~ '^[a-z][a-z_]{0,39}$'),
  -- Sealed: the exact arguments, with the Workspace Key, or with the Installation's key where there is no Workspace yet.
  args text not null check (octet_length(args) <= 420000),
  -- A keyed hash of what was read back, keyed with the confirm id: at the confirm the facts are hashed again and compared.
  fingerprint text not null check (char_length(fingerprint) between 1 and 200),
  state text not null default 'open' check (state in ('checking', 'open', 'confirmed', 'held', 'done', 'stopped', 'failed', 'expired')),
  -- Sealed like args: the first answer, given again to a repeated confirm.
  result text check (result is null or octet_length(result) <= 170000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  decided_at timestamptz
);
create unique index assistant_proposals_one_open on assistant_proposals (slot) where state = 'open';
create index assistant_proposals_person on assistant_proposals (person_id, created_at);
create index assistant_proposals_due on assistant_proposals (state, expires_at);
create index assistant_proposals_old on assistant_proposals (created_at);
create index assistant_proposals_workspace on assistant_proposals (workspace_id);
create index assistant_proposals_key on assistant_proposals (access_key_id);
alter table assistant_proposals enable row level security;
revoke all on table assistant_proposals from public, anon, authenticated;
select attach_demo_guard('assistant_proposals');
-- A Practice Workspace is reached by no key and no assistant (spec 0129).
create trigger practice_refuses before insert or update on assistant_proposals for each row execute function practice_refuses();
insert into demo_closed_tables (table_name, reason) values
  ('assistant_proposals', 'The demo has no Access Keys, so no assistant proposes anything in it (spec 0134).')
on conflict (table_name) do nothing;
-- Erasing a person (spec 0071) deletes their rows. Left out of a Workspace Export and the personal-data download on purpose: rows live
-- 30 days, and what a confirmed proposal did is in the Audit Log and in the thing it changed.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('assistant_proposals', 'person_id', 'erased', 'row');

-- Takes one of the day's proposals BEFORE the change is checked, so refused attempts count too: under a lock per person, so two connections
-- cannot both take the last one. The row is 'checking' and cannot be confirmed. Answers 'limit' when the person has made p_daily in the
-- last 24 hours, else 'ok'.
create function assistant_proposal_create(p_id uuid, p_code_hash text, p_person text, p_key bigint, p_connection uuid, p_workspace uuid,
  p_kind text, p_args text, p_daily integer) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('assistant_proposal:' || p_person));
  if (select count(*) from assistant_proposals where person_id = p_person and created_at > now() - interval '24 hours') >= p_daily then
    return 'limit';
  end if;
  insert into assistant_proposals (id, code_hash, person_id, access_key_id, connection_id, workspace_id, kind, args, fingerprint, state)
    values (p_id, p_code_hash, p_person, p_key, p_connection, p_workspace, p_kind, p_args, 'unchecked', 'checking');
  return 'ok';
end $$;

-- Opens a checked proposal: ends the open one of this connection, and any open one of this key (a key attached to a connection later has
-- another slot). The ten minutes and the five seconds count from here, when the change is read back.
create function assistant_proposal_open(p_id uuid, p_fingerprint text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r assistant_proposals%rowtype;
begin
  select * into r from assistant_proposals where id = p_id and state = 'checking';
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtext('assistant_proposal:' || r.person_id));
  update assistant_proposals set state = 'expired', decided_at = now()
    where state = 'open' and (slot = r.slot or access_key_id = r.access_key_id);
  update assistant_proposals set state = 'open', fingerprint = p_fingerprint, created_at = now(), expires_at = now() + interval '10 minutes'
    where id = p_id and state = 'checking';
  return found;
end $$;

-- Claims a proposal for one confirm, in one transaction: the row is locked, so of two confirms at once only one gets 'claimed'. A wrong id,
-- another key, person or Workspace all answer 'unknown' alike. 'too_soon' (under 5 seconds old) leaves it open.
create function assistant_proposal_claim(p_code_hash text, p_person text, p_key bigint, p_workspace uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r assistant_proposals%rowtype;
begin
  select * into r from assistant_proposals
    where code_hash = p_code_hash and person_id = p_person and access_key_id = p_key and (workspace_id is null or workspace_id = p_workspace)
    for update;
  if not found or r.state = 'checking' then return jsonb_build_object('status', 'unknown'); end if;
  if r.state = 'open' then
    if r.expires_at <= now() then
      update assistant_proposals set state = 'expired', decided_at = now() where id = r.id;
      return jsonb_build_object('status', 'expired');
    end if;
    if r.created_at > now() - interval '5 seconds' then return jsonb_build_object('status', 'too_soon'); end if;
    update assistant_proposals set state = 'confirmed', decided_at = now() where id = r.id;
    return jsonb_build_object('status', 'claimed', 'row', to_jsonb(r));
  end if;
  return jsonb_build_object('status', r.state, 'row', to_jsonb(r));
end $$;

-- Writes how a claimed proposal ended, once.
create function assistant_proposal_finish(p_id uuid, p_state text, p_result text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  if p_state not in ('held', 'done', 'stopped', 'failed') then raise exception 'Not an end of an Assistant Proposal'; end if;
  update assistant_proposals set state = p_state, result = p_result, decided_at = now() where id = p_id and state = 'confirmed';
  get diagnostics n = row_count;
  return n = 1;
end $$;

-- The clean-up: open ones past their ten minutes end; a claimed one that never finished becomes 'failed' and is never run again; rows are
-- deleted 30 days after they were made, whatever their state.
create function assistant_proposals_expire() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_ended integer;
  v_deleted integer;
begin
  update assistant_proposals set state = 'expired', decided_at = now() where state in ('open', 'checking') and expires_at <= now();
  get diagnostics v_ended = row_count;
  update assistant_proposals set state = 'failed', decided_at = now() where state = 'confirmed' and decided_at <= now() - interval '1 hour';
  delete from assistant_proposals where created_at <= now() - interval '30 days';
  get diagnostics v_deleted = row_count;
  return jsonb_build_object('ended', v_ended, 'deleted', v_deleted);
end $$;

-- For the Workspace Key job: args and result sealed, or moved to a newer key version. In a function because they are too long to
-- compare in a request's address; it writes only while both still hold what the job read, and nothing else.
create function seal_assistant_proposal(p_workspace uuid, p_id uuid, p_args_was text, p_args text, p_result_was text, p_result text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  if not coalesce(sealed_format(p_args), false) or (p_result is not null and not sealed_format(p_result)) then raise exception 'Not a sealed value'; end if;
  update assistant_proposals set args = p_args, result = p_result
    where id = p_id and workspace_id = p_workspace and args is not distinct from p_args_was and result is not distinct from p_result_was;
  get diagnostics n = row_count;
  return n = 1;
end $$;
revoke all on function seal_assistant_proposal(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function seal_assistant_proposal(uuid, uuid, text, text, text, text) to service_role;

revoke all on function assistant_proposal_create(uuid, text, text, bigint, uuid, uuid, text, text, integer) from public, anon, authenticated;
revoke all on function assistant_proposal_open(uuid, text) from public, anon, authenticated;
revoke all on function assistant_proposal_claim(text, text, bigint, uuid) from public, anon, authenticated;
revoke all on function assistant_proposal_finish(uuid, text, text) from public, anon, authenticated;
revoke all on function assistant_proposals_expire() from public, anon, authenticated;
grant execute on function assistant_proposal_create(uuid, text, text, bigint, uuid, uuid, text, text, integer) to service_role;
grant execute on function assistant_proposal_open(uuid, text) to service_role;
grant execute on function assistant_proposal_claim(text, text, bigint, uuid) to service_role;
grant execute on function assistant_proposal_finish(uuid, text, text) to service_role;
grant execute on function assistant_proposals_expire() to service_role;

-- The sealing job and its counts learn the new table: both functions as they were (20271204090000), with assistant_proposals added.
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
    when 'forecasts' then key := 'id'; cols := array['breakdown', 'note', 'submitted_by_name', 'entered_by_name']; ncols := array['value']; scope := 'workspace_id = $1';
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
    -- The Inbox of a Practice Workspace (spec 0129): a message's subject and body as JSON, sealed for its row.
    when 'practice_inbox' then key := 'id'; cols := array['content']; scope := 'workspace_id = $1';
    -- A Hierarchy's name and a Hierarchy Item's name (spec 0131).
    when 'hierarchies' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    when 'hierarchy_items' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    when 'hierarchy_numbers' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    -- A stored sum of a Hierarchy (spec 0131).
    when 'hierarchy_sums' then key := 'id'; cols := array[]::text[]; ncols := array['value']; extra := array['item_id', 'number_id', 'period_start']; scope := 'workspace_id = $1';
    -- A Scheduled Export's storage login (spec 0132), named by the export.
    when 'export_destinations' then key := 'export_id'; cols := array['access_key_id', 'secret_key', 'sftp_account', 'sftp_password', 'sftp_key', 'sftp_passphrase']; scope := 'workspace_id = $1';
    -- An Assistant Proposal (spec 0134): what it will do and its first answer, sealed for its row. One for a new Workspace has none and is not listed.
    when 'assistant_proposals' then key := 'id'; cols := array['args', 'result']; scope := 'workspace_id = $1';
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
    'observations', 'observation_history', 'forecasts', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records', 'own_powerpoints', 'workspace_model_keys', 'ask_log', 'chat_proposals', 'ask_dialog_turns', 'practice_inbox', 'hierarchies', 'hierarchy_items', 'hierarchy_numbers', 'hierarchy_sums', 'export_destinations', 'assistant_proposals'] loop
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
