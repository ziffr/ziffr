-- Spreadsheet Sources (spec 0147; GLOSSARY: Spreadsheet Source): where a person's numbers are in a spreadsheet file of
-- theirs, so that the next file is read without asking again. A Source belongs to one person in one Workspace and
-- nobody else sees it. The file is never stored, nor anything from it but the values the person confirms (which are
-- recorded like any other value), their periods and the labels of the confirmed places. Service role only: row level
-- security on with no policy; the core reads and writes, taking the acting person.
create table spreadsheet_sources (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  -- Sealed with the Workspace Key, after the row exists (its id is what it is sealed for).
  name text not null default '' check (octet_length(name) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The automatic way: when a fetched file was last read, what it held back (Metric ids, periods and reason codes,
  -- never words from the file), so the same list is not mailed twice; held_digest does the same for the figures
  -- that were not added on top of a figure already there.
  last_fetched_at timestamptz,
  last_held jsonb not null default '[]'::jsonb check (octet_length(last_held::text) <= 100000),
  held_digest text check (length(held_digest) <= 64)
);
create index spreadsheet_sources_person on spreadsheet_sources (workspace_id, person_id);

-- One place per Metric in a Source. `detail` is the settings and the anchor labels as JSON, sealed.
create table spreadsheet_places (
  id uuid primary key,
  source_id bigint not null references spreadsheet_sources(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id bigint not null references metrics(id) on delete cascade,
  shape text not null check (shape in ('across', 'down', 'single')),
  detail text not null check (octet_length(detail) <= 20000),
  unique (source_id, metric_id)
);
create index spreadsheet_places_metric on spreadsheet_places (metric_id);

-- A name in the file that the person said means a Metric.
create table spreadsheet_names (
  id uuid primary key,
  source_id bigint not null references spreadsheet_sources(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id bigint not null references metrics(id) on delete cascade,
  name text not null check (octet_length(name) <= 2000)
);
create index spreadsheet_names_source on spreadsheet_names (source_id);
create index spreadsheet_names_metric on spreadsheet_names (metric_id);

-- What the person has confirmed once, so a later file may send it by itself: the period of a single cell without a date.
create table spreadsheet_confirmations (
  source_id bigint not null references spreadsheet_sources(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id bigint not null references metrics(id) on delete cascade,
  period_start date not null,
  primary key (source_id, metric_id, period_start)
);
create index spreadsheet_confirmations_metric on spreadsheet_confirmations (metric_id);

-- The key a workflow holds to hand a fetched file to one Source. Stored as a Feed Key is (prefix and SHA-256, shown
-- once), but in a table of its own: it is no Access Key and can do nothing but this.
create table spreadsheet_keys (
  id uuid primary key default gen_random_uuid(),
  source_id bigint not null references spreadsheet_sources(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  prefix text not null unique check (length(prefix) <= 32),
  secret_hash text not null check (length(secret_hash) = 64),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create unique index spreadsheet_keys_one_live on spreadsheet_keys (source_id) where revoked_at is null;

alter table spreadsheet_sources enable row level security;
revoke all on table spreadsheet_sources from public, anon, authenticated;
alter table spreadsheet_places enable row level security;
revoke all on table spreadsheet_places from public, anon, authenticated;
alter table spreadsheet_names enable row level security;
revoke all on table spreadsheet_names from public, anon, authenticated;
alter table spreadsheet_confirmations enable row level security;
revoke all on table spreadsheet_confirmations from public, anon, authenticated;
alter table spreadsheet_keys enable row level security;
revoke all on table spreadsheet_keys from public, anon, authenticated;
insert into demo_closed_tables (table_name, reason) values
  ('spreadsheet_sources', 'Where a person''s numbers are in their own file; the demo''s people are shared.'),
  ('spreadsheet_places', 'Part of a Spreadsheet Source, which the demo refuses.'),
  ('spreadsheet_names', 'Part of a Spreadsheet Source, which the demo refuses.'),
  ('spreadsheet_confirmations', 'Part of a Spreadsheet Source, which the demo refuses.'),
  ('spreadsheet_keys', 'A key that sends values from outside, which the demo refuses.');
select attach_demo_guard('spreadsheet_sources');
select attach_demo_guard('spreadsheet_places');
select attach_demo_guard('spreadsheet_names');
select attach_demo_guard('spreadsheet_confirmations');
select attach_demo_guard('spreadsheet_keys');

-- A key lets something outside send: none in a Practice or Showcase Workspace.
create trigger practice_refuses before insert or update on spreadsheet_keys for each row execute function practice_refuses();

insert into person_references (table_name, column_name, treatment, erasing) values
  ('spreadsheet_sources', 'person_id', 'erased', 'row');

-- A Source is its person's own in that Workspace: it goes, with its key, when they leave it.
create function spreadsheet_sources_leave() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from spreadsheet_sources where workspace_id = old.workspace_id and person_id = old.user_id;
  return old;
end $$;
revoke all on function spreadsheet_sources_leave() from public, anon, authenticated;
create trigger spreadsheet_sources_leave after delete on memberships for each row execute function spreadsheet_sources_leave();

-- The tables with sealed columns, as in 20271262000000, with the Spreadsheet Sources added.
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
    -- Spreadsheet Sources (spec 0147): the Source's name, a place's reading settings and anchor labels, and a name paired with a Metric.
    when 'spreadsheet_sources' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    when 'spreadsheet_places' then key := 'id'; cols := array['detail']; scope := 'workspace_id = $1';
    when 'spreadsheet_names' then key := 'id'; cols := array['name']; scope := 'workspace_id = $1';
    else raise exception 'Not a table with sealed columns: %', p_table;
  end case;
end;
$$;
revoke all on function seal_table(text) from public, anon, authenticated;
