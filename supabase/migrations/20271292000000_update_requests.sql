-- Today's numbers on request (spec 0149; GLOSSARY: Update Request, Provisional value). A Provisional value is kept
-- beside the Observations, never among them: everything that reads Observations (whether a number is in, the Unusual
-- Value check, Approval, publish, lock, Alerts, comparisons, totals, Snapshots) leaves it out by construction.
-- Written and read by the core only: row level security is on and no browser role has a grant. Add-only.

create table update_requests (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  requested_by text not null references profiles(id) on delete cascade,
  dashboard_id bigint,
  created_at timestamptz not null default now(),
  -- The last day it can be answered: the next working day after the one it was made on.
  expires_on date not null,
  cancelled_at timestamptz,
  -- When the requester was told it is over (all in, or expired): once.
  told_at timestamptz
);
create index update_requests_open on update_requests (workspace_id) where told_at is null;

create table update_request_metrics (
  request_id bigint not null references update_requests(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id integer not null references metrics(id) on delete cascade,
  period_start date not null,
  asked_on date not null,
  answered_at timestamptz,
  primary key (request_id, metric_id),
  -- A Metric is asked for at most once a day, however many people press.
  unique (metric_id, asked_on)
);

create table provisional_values (
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id integer not null references metrics(id) on delete cascade,
  period_start date not null,
  as_of date not null,
  value numeric,
  value_sealed text,
  submitter_id text references profiles(id) on delete set null,
  source text not null,
  request_id bigint references update_requests(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint provisional_values_one_value check (num_nonnulls(value, value_sealed) = 1)
);
create index provisional_values_metric on provisional_values (metric_id, period_start, created_at desc);

-- A Prompt of an Update Request: it never counts as the period having been asked for.
alter table prompts add column update_request_id bigint references update_requests(id) on delete cascade;

alter table update_requests enable row level security;
revoke all on table update_requests from public, anon, authenticated;
select attach_demo_guard('update_requests');
alter table update_request_metrics enable row level security;
revoke all on table update_request_metrics from public, anon, authenticated;
select attach_demo_guard('update_request_metrics');
alter table provisional_values enable row level security;
revoke all on table provisional_values from public, anon, authenticated;
select attach_demo_guard('provisional_values');
insert into demo_closed_tables (table_name, reason) values
  ('update_requests', 'Nobody sends an Update Request in the demo (spec 0149).'),
  ('update_request_metrics', 'Nobody sends an Update Request in the demo (spec 0149).'),
  ('provisional_values', 'The demo has no Update Requests, so no Provisional values (spec 0149).')
on conflict (table_name) do nothing;

-- A Provisional value's number is sealed with the Workspace Key.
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
    when 'pack_drafts' then key := 'id'; cols := array['document', 'name', 'github_address', 'publishing', 'publish_status', 'flows']; scope := 'workspace_id = $1';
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
    when 'provisional_values' then key := 'id'; cols := array[]::text[]; ncols := array['value']; scope := 'workspace_id = $1';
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
    'observations', 'observation_history', 'forecasts', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records', 'own_powerpoints', 'workspace_model_keys', 'ask_log', 'chat_proposals', 'ask_dialog_turns', 'practice_inbox', 'hierarchies', 'hierarchy_items', 'hierarchy_numbers', 'hierarchy_sums', 'export_destinations', 'assistant_proposals', 'provisional_values'] loop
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

-- A Webhook message about a Provisional value says so.
alter table webhook_sends add column provisional boolean;

-- Only counts what was told once (spec 0148); no visitor writes it. It was on neither list of the demo (spec 0051).
insert into demo_closed_tables (table_name, reason) values ('webhook_events_once', 'Webhooks are not for the demo') on conflict do nothing;

-- Retention also removes the Provisional values of the periods it condenses or deletes.
create or replace function retention_remove_values(p_ws uuid, p_metric int, p_from date, p_to date, p_periods date[], p_expected int, p_states boolean, p_condensed uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ids bigint[]; old_ids bigint[]; n_obs int; n_rows int; n_hist int; n_targets int; n_states int := 0;
begin
  perform 1 from metrics where id = p_metric and workspace_id = p_ws for update;
  if not found then raise exception using errcode = 'ZF445', message = 'That Metric was not found'; end if;
  if p_condensed is not null and not exists (select 1 from condensed_values c where c.id = p_condensed and c.workspace_id = p_ws
      and c.metric_id = p_metric and c.period_start = p_from and c.period_end = p_to) then
    raise exception using errcode = 'ZF445', message = 'The Condensed Value is no longer there';
  end if;
  if exists (select 1 from period_states s where s.metric_id = p_metric and s.state in ('asked', 'submitted', 'approval')
      and s.period_start between p_from and p_to and (p_periods is null or s.period_start = any (p_periods)))
    or exists (select 1 from actions a where a.workspace_id = p_ws and a.metric_id = p_metric and a.status in ('open', 'answered')
      and a.period_start between p_from and p_to and (p_periods is null or a.period_start = any (p_periods)))
    or exists (select 1 from actions a join thread_messages t on t.action_id = a.id where a.workspace_id = p_ws and a.metric_id = p_metric
      and t.correction_status = 'proposed' and a.period_start between p_from and p_to and (p_periods is null or a.period_start = any (p_periods))) then
    raise exception using errcode = 'ZF444', message = 'Open work holds a period';
  end if;
  select coalesce(array_agg(o.id), '{}') into ids from observations o
    where o.workspace_id = p_ws and o.metric_id = p_metric and o.period_start between p_from and p_to and (p_periods is null or o.period_start = any (p_periods));
  if coalesce(array_length(ids, 1), 0) <> p_expected then
    raise exception using errcode = 'ZF445', message = 'The values changed since they were counted';
  end if;
  select coalesce(array_agg(distinct h.observation_id), '{}') into old_ids from observation_history h
    where h.workspace_id = p_ws and h.metric_id = p_metric and h.period_start between p_from and p_to and (p_periods is null or h.period_start = any (p_periods));
  delete from breakdown_rows where workspace_id = p_ws and observation_id = any (ids);
  get diagnostics n_rows = row_count;
  delete from breakdown_history where workspace_id = p_ws and observation_id = any (ids || old_ids);
  delete from observations where workspace_id = p_ws and id = any (ids);
  get diagnostics n_obs = row_count;
  delete from observation_history where workspace_id = p_ws and metric_id = p_metric
    and period_start between p_from and p_to and (p_periods is null or period_start = any (p_periods));
  get diagnostics n_hist = row_count;
  -- The Value Notes of those periods go with their values (spec 0064); the download before a delete holds them.
  delete from value_notes where workspace_id = p_ws and metric_id = p_metric
    and period_start between p_from and p_to and (p_periods is null or period_start = any (p_periods));
  -- Provisional values are numbers too (spec 0149): those of the periods go with them.
  delete from provisional_values where workspace_id = p_ws and metric_id = p_metric
    and period_start between p_from and p_to and (p_periods is null or period_start = any (p_periods));
  delete from series_values where workspace_id = p_ws and metric_id = p_metric and kind = 'target'
    and period_start between p_from and p_to and (p_periods is null or period_start = any (p_periods));
  get diagnostics n_targets = row_count;
  if p_states then
    delete from period_states where metric_id = p_metric and period_start between p_from and p_to and (p_periods is null or period_start = any (p_periods));
    get diagnostics n_states = row_count;
  end if;
  return jsonb_build_object('values', n_obs, 'breakdown_rows', n_rows, 'superseded', n_hist, 'targets', n_targets, 'states', n_states);
end $$;
revoke all on function retention_remove_values(uuid, int, date, date, date[], int, boolean, uuid) from public, anon, authenticated;
grant execute on function retention_remove_values(uuid, int, date, date, date[], int, boolean, uuid) to service_role;
