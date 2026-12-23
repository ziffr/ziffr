-- Numbers on a Hierarchy, their cells, and access on an item (GLOSSARY: Hierarchy Number, Hierarchy cell, Item Access;
-- spec 0131, ticket #3501). A cell is a Metric that names its item and number. Access on an item is not stored as Shares:
-- the core works it out on every read from the tree as it stands this month (packages/core/src/hierarchy-access.ts).

create table hierarchy_numbers (
  id uuid primary key,
  workspace_id uuid not null references workspaces (id) on delete cascade,
  hierarchy_id uuid not null references hierarchies (id) on delete cascade,
  name text not null, -- sealed
  rule text not null check (rule in ('added_up', 'own')),
  kind text not null default 'number' check (kind in ('number', 'rating')),
  scale jsonb,
  period text not null check (period in ('day', 'week', 'month', 'quarter', 'year')),
  aggregation text not null check (aggregation in ('sum', 'average', 'last', 'none')),
  format text not null check (format in ('number', 'currency', 'percent')),
  unit text not null default '' check (char_length(unit) <= 20),
  unit_position text not null default 'after' check (unit_position in ('before', 'after')),
  polarity text not null check (polarity in ('higher', 'lower', 'target')),
  decimals integer not null default 0 check (decimals between 0 and 6),
  created_by text references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- A Rating and a number with Aggregation none cannot be added up.
  check (rule <> 'added_up' or (kind = 'number' and aggregation <> 'none'))
);
create index hierarchy_numbers_hierarchy on hierarchy_numbers (hierarchy_id);

create function hierarchy_numbers_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from hierarchies where id = new.hierarchy_id and workspace_id = new.workspace_id for update;
  if not found then raise exception 'No such Hierarchy' using errcode = 'ZF4H4'; end if;
  if (select count(*) from hierarchy_numbers where hierarchy_id = new.hierarchy_id) >= 10 then
    raise exception 'A Hierarchy takes at most 10 numbers' using errcode = 'ZF4H5';
  end if;
  return new;
end $$;
create trigger hierarchy_numbers_cap before insert on hierarchy_numbers for each row execute function hierarchy_numbers_cap();

create table hierarchy_access (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces (id) on delete cascade,
  item_id uuid not null references hierarchy_items (id) on delete cascade,
  user_id text,
  group_id bigint references groups (id) on delete cascade,
  created_by text references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((user_id is null) <> (group_id is null)),
  -- Gone with the membership: a person who left the Workspace has no access to come back to.
  foreign key (workspace_id, user_id) references memberships (workspace_id, user_id) on delete cascade,
  unique (item_id, user_id),
  unique (item_id, group_id)
);
create index hierarchy_access_workspace on hierarchy_access (workspace_id);

alter table hierarchy_numbers enable row level security;
revoke all on table hierarchy_numbers from public, anon, authenticated;
select attach_demo_guard('hierarchy_numbers');
alter table hierarchy_access enable row level security;
revoke all on table hierarchy_access from public, anon, authenticated;
select attach_demo_guard('hierarchy_access');

insert into person_references (table_name, column_name, treatment, erasing) values
  ('hierarchy_numbers', 'created_by', 'erased', 'value'),
  ('hierarchy_access', 'created_by', 'erased', 'value'),
  ('hierarchy_access', 'user_id', 'erased', 'row');

insert into demo_closed_tables (table_name, reason) values
  ('hierarchy_numbers', 'Hierarchies are not part of the demo.'),
  ('hierarchy_access', 'Hierarchies are not part of the demo.')
on conflict (table_name) do nothing;

-- A cell is a Metric of one item and one number. It is always marked (left out of ordinary lists) and there is one each.
alter table metrics add column hierarchy_item_id uuid references hierarchy_items (id) on delete cascade;
alter table metrics add column hierarchy_number_id uuid references hierarchy_numbers (id) on delete cascade;
alter table metrics add constraint metrics_cell_is_marked check (hierarchy_item_id is null or hierarchy_cell);
alter table metrics add constraint metrics_cell_is_whole check ((hierarchy_item_id is null) = (hierarchy_number_id is null));
create unique index metrics_cell_once on metrics (hierarchy_item_id, hierarchy_number_id) where hierarchy_item_id is not null;

-- Cells are shared only through the Hierarchy: no Share of one, no Offer, no part of a Total, no input of a formula. Kept
-- here so that no way in (form, API, MCP, invitation, import) has to remember it.
create function hierarchy_cell_not_shared() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_ids int[];
begin
  if tg_table_name = 'shares' then
    if new.object_type <> 'metric' then return new; end if;
    v_ids := array[new.object_id];
  elsif tg_table_name in ('offers', 'release_list_items', 'releases') then v_ids := array[new.metric_id];
  else v_ids := array[new.total_id, new.part_id];
  end if;
  if exists (select 1 from metrics where id = any (v_ids) and hierarchy_item_id is not null) then
    raise exception 'A number of a Hierarchy is shared only through the Hierarchy' using errcode = 'ZF4H6';
  end if;
  return new;
end $$;
create trigger hierarchy_cell_not_shared before insert or update on shares for each row execute function hierarchy_cell_not_shared();
create trigger hierarchy_cell_not_shared before insert or update of metric_id on offers for each row execute function hierarchy_cell_not_shared();
create trigger hierarchy_cell_not_shared before insert or update on total_parts for each row execute function hierarchy_cell_not_shared();
-- Nor released to a Release List's Recipients (spec 0081).
create trigger hierarchy_cell_not_shared before insert or update of metric_id on release_list_items for each row execute function hierarchy_cell_not_shared();
create trigger hierarchy_cell_not_shared before insert or update of metric_id on releases for each row execute function hierarchy_cell_not_shared();

create function hierarchy_cell_not_calculated() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from metrics c where c.workspace_id = new.workspace_id and c.hierarchy_item_id is not null
      and position('{' || c.slug || '}' in new.formula) > 0) then
    raise exception 'A formula cannot read a number of a Hierarchy' using errcode = 'ZF4H7';
  end if;
  return new;
end $$;
create trigger hierarchy_cell_not_calculated before insert or update of formula on metrics
  for each row when (new.formula is not null) execute function hierarchy_cell_not_calculated();

-- Cells do not count against the Workspace Limit, the trial's cap or an Organisation's pool.
create or replace function workspace_metric_count(p_workspace uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from metrics where workspace_id = p_workspace and archived_at is null and hierarchy_item_id is null
$$;

create or replace function organisation_pool_count(p_org uuid) returns int
language plpgsql volatile security definer set search_path = public as $$
declare v int;
begin
  select count(*)::int into v from metrics m join workspaces w on w.id = m.workspace_id
  where w.organisation_id = p_org and m.archived_at is null and m.hierarchy_item_id is null and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and w.trial_ends_at is null and w.practice_for is null;
  return v;
end $$;

create or replace function workspaces_pool_release() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid := metric_pool_org(old.id);
begin
  if v_org is not null then
    update organisation_pools set used = greatest(used - (select count(*)::int from metrics where workspace_id = old.id and archived_at is null and hierarchy_item_id is null), 0)
    where organisation_id = v_org;
  end if;
  return old;
end $$;

drop trigger metrics_within_limit on metrics;
create trigger metrics_within_limit before insert or update of archived_at, workspace_id on metrics
  for each row when (new.hierarchy_item_id is null) execute function metrics_within_limit();
drop trigger metrics_limit_settle on metrics;
create trigger metrics_limit_settle after delete or update of archived_at, workspace_id on metrics
  for each row when (old.hierarchy_item_id is null) execute function metrics_limit_settle();
drop trigger metrics_within_pool on metrics;
create trigger metrics_within_pool before insert or update of archived_at, workspace_id on metrics
  for each row when (new.hierarchy_item_id is null) execute function metrics_within_pool();
drop trigger metrics_pool_release on metrics;
create trigger metrics_pool_release after delete or update of archived_at, workspace_id on metrics
  for each row when (old.hierarchy_item_id is null) execute function metrics_pool_release();

create or replace function metrics_per_trial() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where id = new.workspace_id and trial_ends_at is not null for update;
  if not found then return new; end if;
  if (select count(*) from metrics where workspace_id = new.workspace_id and hierarchy_item_id is null) >= (trial_limit_numbers()).metrics then
    raise exception using errcode = 'ZF430', message = 'metrics_per_trial';
  end if;
  return new;
end $$;
drop trigger metrics_per_trial on metrics;
create trigger metrics_per_trial before insert on metrics
  for each row when (new.hierarchy_item_id is null) execute function metrics_per_trial();

-- The number's name is sealed with the Workspace Key.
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
    when 'hierarchy_numbers' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    -- A Scheduled Export's storage login (spec 0132), named by the export.
    when 'export_destinations' then key := 'export_id'; cols := array['access_key_id', 'secret_key', 'sftp_account', 'sftp_password', 'sftp_key', 'sftp_passphrase']; scope := 'workspace_id = $1';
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
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records', 'own_powerpoints', 'workspace_model_keys', 'ask_log', 'chat_proposals', 'ask_dialog_turns', 'practice_inbox', 'hierarchies', 'hierarchy_items', 'hierarchy_numbers', 'export_destinations'] loop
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
