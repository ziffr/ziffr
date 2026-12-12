-- Raw Records (spec 0110, ticket 1): every submitted value becomes a Raw Record of its period, and a Metric gets an
-- In-period Aggregation (Last, First, Sum, Average, Min, Max). This ticket is the table, the column and the conversion
-- only: observations are not changed and nothing reads raw_records yet, so every figure stays exactly as it was.
--
-- Down path (by hand; nothing depends on it yet): drop table raw_records; alter table metrics drop column
-- in_period_aggregation; drop functions convert_to_raw_records(uuid) and map_submission_rules(uuid); restore seal_table and seal_counts from the previous
-- migration; delete the raw_records rows of demo_closed_tables.
select set_config('ziffr.demo_seed', 'on', true);

-- 1. The In-period Aggregation, from the old Submission Rule: overwrite and keep both = Last, add = Sum, reject = First.
-- The Submission Rule column stays; ticket 2 retires it.
alter table metrics add column if not exists in_period_aggregation text not null default 'last'
  check (in_period_aggregation in ('last', 'first', 'sum', 'average', 'min', 'max'));
-- One function so the test can run the very same mapping on Metrics made after the migration. It only moves Metrics still
-- at the default; nothing calls it but the migration and the test, and ticket 2 drops it with the Submission Rule.
create or replace function map_submission_rules(p_workspace uuid default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  update metrics set in_period_aggregation = case submission_rule when 'add' then 'sum' else 'first' end
   where in_period_aggregation = 'last' and submission_rule in ('add', 'reject') and (p_workspace is null or workspace_id = p_workspace);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function map_submission_rules(uuid) from public, anon, authenticated;
grant execute on function map_submission_rules(uuid) to service_role;
select map_submission_rules(null);

-- 2. The table. A value is kept as stored (plain or sealed), bound to the observation it came from. Spec 0110 lets a raw
-- record outlive its observation (later tickets add ones with none: superseded, voided, folded), so there is no foreign
-- key to observations; a trigger below removes the raw records of a deleted observation instead (every way a value is
-- deleted: purge, Undo, reset, retention, a Metric's or Workspace's deletion). Its Workspace and Metric cascade.
-- No person column: who submitted stays on the observation, so erase-person has nothing to do here.
create table if not exists raw_records (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id integer not null references metrics(id) on delete cascade,
  period_start date not null,
  observation_id bigint,
  value numeric,
  value_sealed text,
  state text not null default 'live' check (state in ('live', 'superseded', 'voided', 'folded')),
  source text,
  feed_call text,
  created_at timestamptz not null default now(),
  constraint raw_records_one_value check (num_nonnulls(value, value_sealed) = 1)
);
create unique index if not exists raw_records_observation on raw_records (observation_id) where observation_id is not null;
create index if not exists raw_records_period on raw_records (metric_id, period_start, id);
create index if not exists raw_records_workspace on raw_records (workspace_id);
alter table raw_records enable row level security;
revoke all on table raw_records from public, anon, authenticated;
select attach_demo_guard('raw_records');
insert into demo_closed_tables (table_name, reason) values ('raw_records', 'Visitors change Period Figures through observations; raw records are written by the core only')
  on conflict do nothing;

-- 2b. A deleted observation takes its raw records with it. The demo guard would refuse the delete on this closed table
-- during a visit, so the flag is raised for this one statement and put back as it was (never left on).
create or replace function raw_records_follow_observation() returns trigger
language plpgsql security definer set search_path = public as $$
declare was text := current_setting('ziffr.demo_seed', true);
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  delete from raw_records where observation_id = old.id;
  perform set_config('ziffr.demo_seed', coalesce(was, ''), true);
  return old;
end $$;
revoke all on function raw_records_follow_observation() from public, anon, authenticated;
drop trigger if exists raw_records_follow_observation on observations;
create trigger raw_records_follow_observation after delete on observations
  for each row execute function raw_records_follow_observation();

-- 3. The conversion: one live Raw Record per observation row, oldest first (so the older values a Keep every value
-- Metric left in a period come before the newest). The value is copied as stored, sealed text and all. Idempotent: an
-- observation that has a Raw Record is skipped. One Workspace, or all when null. Observations written after this
-- migration are not mirrored yet; ticket 2 runs this again before it starts to read raw records.
create or replace function convert_to_raw_records(p_workspace uuid default null) returns bigint
language plpgsql security definer set search_path = public as $$
declare n bigint;
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  insert into raw_records (workspace_id, metric_id, period_start, observation_id, value, value_sealed, state, source, created_at)
  select o.workspace_id, o.metric_id, o.period_start, o.id, o.value, o.value_sealed, 'live', o.source, o.created_at
    from observations o
   where (p_workspace is null or o.workspace_id = p_workspace)
     and num_nonnulls(o.value, o.value_sealed) = 1
     and not exists (select 1 from raw_records r where r.observation_id = o.id)
   order by o.metric_id, o.period_start, o.created_at, o.id
  on conflict do nothing;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function convert_to_raw_records(uuid) from public, anon, authenticated;
grant execute on function convert_to_raw_records(uuid) to service_role;

select convert_to_raw_records(null);

-- 4. The key job covers the new table: its number is sealed for the observation it was copied from.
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
    else raise exception 'Not a table with sealed columns: %', p_table;
  end case;
end;
$$;
revoke all on function seal_table(text) from public, anon, authenticated;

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
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records'] loop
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

-- The demo flag was for this migration only.
select set_config('ziffr.demo_seed', 'off', true);
