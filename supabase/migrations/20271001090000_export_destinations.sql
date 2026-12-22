-- Pushing Export Runs to S3-compatible storage (GLOSSARY: Scheduled Export, Export Run; spec 0132, ticket 4, #3518; ADR 0023):
-- one destination per Scheduled Export, its login sealed with the Workspace Key, and how far each run's push has come.
-- Add-only.

create table export_destinations (
  export_id uuid primary key references scheduled_exports(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  endpoint text not null check (length(endpoint) <= 300),
  region text not null check (length(region) <= 64),
  bucket text not null check (length(bucket) <= 63),
  prefix text not null check (length(prefix) <= 220),
  -- The login, sealed with the Workspace Key where the Installation seals. Written and used; never read back to anybody.
  access_key_id text not null,
  secret_key text not null,
  updated_at timestamptz not null default now(),
  -- When Test connection last ran, so that it cannot be hammered.
  tested_at timestamptz not null default '1970-01-01'
);
create index export_destinations_workspace_idx on export_destinations (workspace_id);

alter table export_destinations enable row level security;
revoke all on table export_destinations from public, anon, authenticated;
grant select, insert, update, delete on table export_destinations to service_role;
select attach_demo_guard('export_destinations');
insert into demo_closed_tables (table_name, reason) values ('export_destinations', 'The demo sends no files.') on conflict do nothing;
create trigger practice_refuses before insert or update on export_destinations for each row execute function practice_refuses();

-- Null push_state: this run is not pushed. `waiting` until it has arrived, `failed` when Ziffr gave up, `cancelled` when
-- there is nothing to send any more (destination removed, export deleted, files withdrawn before a first attempt).
alter table export_runs
  add column push_state text check (push_state in ('waiting', 'pushed', 'failed', 'cancelled')),
  add column push_attempts integer not null default 0,
  add column push_next_at timestamptz,
  add column push_claim uuid,
  add column push_claimed_until timestamptz,
  add column pushed_at timestamptz,
  add column push_problem text check (push_problem in ('unreachable', 'refused', 'no_bucket', 'redirect', 'storage', 'files', 'off')),
  add column push_mailed_at timestamptz;
create index export_runs_push_idx on export_runs (push_next_at) where push_state = 'waiting';
create index export_runs_push_mail_idx on export_runs (export_id) where push_state = 'failed' and push_mailed_at is null;

-- A run that becomes ready while its export has a destination waits to be pushed.
create function export_run_wants_push() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from export_destinations where export_id = new.export_id and workspace_id = new.workspace_id) then
    new.push_state := 'waiting';
    new.push_next_at := now() - interval '1 minute'; -- due at once, also where the job's clock is a little behind
  end if;
  return new;
end $$;
create trigger export_run_wants_push before update of status on export_runs for each row
  when (old.status = 'running' and new.status = 'ready') execute function export_run_wants_push();

-- A removed destination (also with its Scheduled Export) ends what was still waiting for it.
create function export_push_cancelled() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update export_runs set push_state = 'cancelled', push_claim = null where export_id = old.export_id and push_state = 'waiting';
  return old;
end $$;
create trigger export_push_cancelled after delete on export_destinations for each row execute function export_push_cancelled();

-- Takes one waiting run for one push, so two job calls never push it at the same time. The attempt counts when it starts,
-- so that a push that dies half way waits as long as one that failed. Answers the claim, or null.
create function claim_export_push(p_run uuid, p_now timestamptz, p_until timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r export_runs%rowtype;
begin
  update export_runs set push_claim = gen_random_uuid(), push_claimed_until = p_until, push_attempts = push_attempts + 1
   where id = p_run and push_state = 'waiting' and status = 'ready' and files_deleted_at is null and expires_at > p_now
     and push_next_at <= p_now and (push_claimed_until is null or push_claimed_until <= p_now)
   returning * into r;
  if not found then return null; end if;
  return jsonb_build_object('claim', r.push_claim, 'attempts', r.push_attempts);
end $$;

-- The pushes that are due, the Workspaces taking turns: everyone's oldest first, then everyone's second, and at most
-- p_per_workspace of one Workspace, so a Workspace with many runs cannot fill the list.
create function due_export_pushes(p_now timestamptz, p_per_workspace integer, p_limit integer)
returns table (id uuid, workspace_id uuid, export_id uuid, number integer, created_at timestamptz, files jsonb)
language sql stable set search_path = public as $$
  select id, workspace_id, export_id, number, created_at, files from (
    select r.id, r.workspace_id, r.export_id, r.number, r.created_at, r.files, r.push_next_at,
      row_number() over (partition by r.workspace_id order by r.push_next_at, r.number) as turn
    from export_runs r
    where r.push_state = 'waiting' and r.files_deleted_at is null and r.push_next_at <= p_now
      and (r.push_claimed_until is null or r.push_claimed_until < p_now)
  ) due where turn <= p_per_workspace order by turn, push_next_at limit p_limit
$$;
revoke execute on function due_export_pushes(timestamptz, integer, integer) from public, anon, authenticated;
grant execute on function due_export_pushes(timestamptz, integer, integer) to service_role;

-- What can no longer be pushed. Expired files, or files gone after a push had already failed, are a failure the Owners hear of;
-- an export deleted, a Workspace closed or files withdrawn before any attempt are not.
create function settle_export_pushes(p_now timestamptz) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  update export_runs set
    push_state = case
      when coalesce(files_deleted_reason, '') in ('export_deleted', 'workspace_closed') then 'cancelled'
      when coalesce(files_deleted_reason, 'expired') = 'expired' or push_problem is not null then 'failed'
      else 'cancelled' end,
    push_claim = null
   where push_state = 'waiting' and (files_deleted_at is not null or expires_at <= p_now)
     and (push_claimed_until is null or push_claimed_until <= p_now);
  get diagnostics n = row_count;
  return n;
end $$;

-- The login is unreadable once the Workspace's last key is destroyed: it goes with it.
create function export_destinations_on_key_gone() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from workspace_keys where workspace_id = old.workspace_id) then
    delete from export_destinations where workspace_id = old.workspace_id;
  end if;
  return null;
end $$;
create trigger export_destinations_go after delete on workspace_keys for each row execute function export_destinations_on_key_gone();

do $$
declare f text;
begin
  foreach f in array array['export_run_wants_push()', 'export_push_cancelled()', 'claim_export_push(uuid, timestamptz, timestamptz)', 'settle_export_pushes(timestamptz)', 'export_destinations_on_key_gone()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- The sealed columns: the login joins the re-encryption job and its counts.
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
    -- The Inbox of a Practice Workspace (spec 0129): a message's subject and body as JSON, sealed for its row.
    when 'practice_inbox' then key := 'id'; cols := array['content']; scope := 'workspace_id = $1';
    -- A Hierarchy's name and a Hierarchy Item's name (spec 0131).
    when 'hierarchies' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    when 'hierarchy_items' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    -- A Scheduled Export's storage login (spec 0132), named by the export.
    when 'export_destinations' then key := 'export_id'; cols := array['access_key_id', 'secret_key']; scope := 'workspace_id = $1';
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
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records', 'own_powerpoints', 'workspace_model_keys', 'ask_log', 'chat_proposals', 'ask_dialog_turns', 'practice_inbox', 'hierarchies', 'hierarchy_items', 'export_destinations'] loop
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
