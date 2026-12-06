-- People linking themselves to WhatsApp (spec 0075, ticket 3; GLOSSARY: Connector, Contact, Workspace). A person or Contact
-- links one WhatsApp account per Workspace by sending its number a one-time code; Meta's id for the account and the phone
-- number where Meta gives one are sealed with the Workspace Key like a Contact's details, and the account is found again by
-- a blind index. Service role only: row level security stays on with no policies.

create table whatsapp_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  -- Sealed: Meta's id of the account (usually its number), and the number where Meta names it.
  wa_id text not null check (char_length(wa_id) between 1 and 4000),
  wa_index text not null check (char_length(wa_index) between 1 and 200),
  phone text check (char_length(phone) <= 4000),
  linked_at timestamptz not null default now(),
  -- Sending the code is the person's agreement to be messaged (opt-in).
  opted_in_at timestamptz not null default now(),
  -- The last message this account sent: the 24-hour window in which free text may be sent starts here.
  last_inbound_at timestamptz not null default now(),
  -- Set when the link was made: a confirmation is owed to the chat (sending is a later step, and clears it).
  confirmation_owed_at timestamptz,
  unique (workspace_id, person_id)
);
-- One account is one person in a Workspace.
create unique index whatsapp_links_account on whatsapp_links (workspace_id, wa_index);
alter table whatsapp_links enable row level security;
revoke all on table whatsapp_links from public, anon, authenticated;

-- What waits for one person in one Workspace, only as a hash: a code a member made ('member'), one made on a Contact's
-- personal form ('form'), or, once a Contact's code arrived from WhatsApp, the request they confirm by email ('confirm'),
-- which holds the account that sent it and the four digits that chat is to be told. A new one ends the last.
create table whatsapp_link_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('member', 'form', 'confirm')),
  -- Sealed (a 'confirm' request only).
  wa_id text check (char_length(wa_id) between 1 and 4000),
  phone text check (char_length(phone) <= 4000),
  digits text check (char_length(digits) between 1 and 4000),
  -- The digits have been sent to the chat (sending is a later step).
  digits_told_at timestamptz,
  address_mark text check (address_mark ~ '^[0-9a-f]{32}$'),
  tries int not null default 0 check (tries >= 0),
  created_at timestamptz not null default now(),
  unique (workspace_id, person_id),
  check ((kind = 'confirm') = (wa_id is not null and digits is not null and address_mark is not null))
);
alter table whatsapp_link_codes enable row level security;
revoke all on table whatsapp_link_codes from public, anon, authenticated;

-- Every message Meta sent, claimed by its id before anything else, so a retry (Meta tries for up to seven days) changes
-- nothing. Rows go after 31 days (the job that prunes Teams' ids).
create table whatsapp_messages (
  -- Per Workspace: one connection can never use up an id another is sent.
  workspace_id uuid not null references workspaces(id) on delete cascade,
  message_id text not null check (char_length(message_id) between 1 and 300),
  received_at timestamptz not null default now(),
  primary key (workspace_id, message_id)
);
create index whatsapp_messages_received on whatsapp_messages (received_at);
alter table whatsapp_messages enable row level security;
revoke all on table whatsapp_messages from public, anon, authenticated;

-- The demo connects nothing (spec 0051), and a Practice Workspace neither (spec 0063).
select attach_demo_guard('public.whatsapp_links');
select attach_demo_guard('public.whatsapp_link_codes');
select attach_demo_guard('public.whatsapp_messages');
insert into demo_closed_tables (table_name, reason) values
  ('whatsapp_links', 'The demo connects no WhatsApp account; it plays WhatsApp in the Outbox (spec 0075).'),
  ('whatsapp_link_codes', 'The demo connects no WhatsApp account; it plays WhatsApp in the Outbox (spec 0075).'),
  ('whatsapp_messages', 'The demo receives nothing from WhatsApp (spec 0075).')
  on conflict (table_name) do nothing;
create trigger practice_refuses before insert or update on whatsapp_links for each row execute function practice_refuses();
create trigger practice_refuses before insert or update on whatsapp_link_codes for each row execute function practice_refuses();

-- The inventory of what holds a person (spec 0071): the links and waiting codes go with the person; the account's id,
-- index, number and digits go with their row.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('whatsapp_links', 'person_id', 'erased', 'row'),
  ('whatsapp_link_codes', 'person_id', 'erased', 'row'),
  ('whatsapp_links', 'wa_id', 'erased', 'statement'),
  ('whatsapp_links', 'wa_index', 'erased', 'statement'),
  ('whatsapp_links', 'phone', 'erased', 'statement'),
  ('whatsapp_link_codes', 'wa_id', 'erased', 'statement'),
  ('whatsapp_link_codes', 'phone', 'erased', 'statement'),
  ('whatsapp_link_codes', 'digits', 'erased', 'statement');

-- Whoever is neither a member nor a Contact of a Workspace any more is nobody there in WhatsApp.
create function whatsapp_links_person_gone() returns trigger language plpgsql security definer set search_path = public as $$
declare ws uuid := old.workspace_id; who text;
begin
  who := to_jsonb(old) ->> tg_argv[0];
  if exists (select 1 from memberships m where m.workspace_id = ws and m.user_id = who)
    or exists (select 1 from contacts c where c.workspace_id = ws and c.person_id = who) then return null; end if;
  delete from whatsapp_link_codes where workspace_id = ws and person_id = who;
  delete from whatsapp_links where workspace_id = ws and person_id = who;
  return null;
end $$;
create trigger whatsapp_links_member_gone after delete on memberships
  for each row execute function whatsapp_links_person_gone('user_id');
create trigger whatsapp_links_contact_gone after delete on contacts
  for each row execute function whatsapp_links_person_gone('person_id');
revoke execute on function whatsapp_links_person_gone() from public, anon, authenticated;

-- A Contact's confirmation emails are counted like Telegram's (claim_test_message), under a way of their own.
alter table test_message_sends drop constraint test_message_sends_way_check;
alter table test_message_sends add constraint test_message_sends_way_check check (way in ('email', 'slack', 'telegram', 'teams', 'whatsapp'));

-- The sealing job, the key change and their counts learn the new tables: the functions as they were, with them added.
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
    when 'metrics' then key := 'id'; cols := array['description', 'name', 'calculation_note', 'other_names']; ncols := array['target_min', 'target_max']; scope := 'workspace_id = $1';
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
    -- A Slack connection's bot token, named by its Workspace; a revoked connection keeps no token (see below), so it is not listed.
    when 'slack_installations' then key := 'workspace_id'; cols := array['bot_token']; scope := 'workspace_id = $1 and revoked_at is null';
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
    when 'whatsapp_connections' then key := 'workspace_id'; cols := array['app_secret', 'token']; scope := 'workspace_id = $1';
    -- Who is who in WhatsApp (spec 0075): a person's WhatsApp id and number, and a waiting confirmation's account and digits.
    when 'whatsapp_links' then key := 'id'; cols := array['wa_id', 'phone']; scope := 'workspace_id = $1';
    when 'whatsapp_link_codes' then key := 'code_hash'; cols := array['wa_id', 'phone', 'digits']; scope := 'workspace_id = $1';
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
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes'] loop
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
revoke all on function seal_counts(uuid, integer) from public, anon, authenticated;
grant execute on function seal_counts(uuid, integer) to service_role;

create or replace function seal_candidates(p_workspace uuid, p_table text, p_current integer, p_skip text[], p_limit integer)
returns setof jsonb language plpgsql stable security definer set search_path = public as $$
declare
  t record;
  c text;
  wanted text := '';
  picked text := '';
begin
  select * into t from seal_table(p_table);
  if p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'Between 1 and 1000 rows at a time.';
  end if;
  foreach c in array t.cols loop
    picked := picked || format(' or (%1$I is not null and (not sealed_format(%1$I) or sealed_version(%1$I) < $2))', c);
    wanted := wanted || format(', %1$I', c);
  end loop;
  -- A number: a plain one still to be sealed (as its exact text), or a sealed one under an older key version.
  foreach c in array t.ncols loop
    picked := picked || format(' or %1$I is not null or (%2$I is not null and sealed_version(%2$I) < $2)', c, c || '_sealed');
    wanted := wanted || format(', %1$I::text as %1$I, %2$I', c, c || '_sealed');
  end loop;
  foreach c in array t.extra loop
    wanted := wanted || format(', %1$I', c);
  end loop;
  if p_table = 'audit_events' then
    picked := picked || ' or not sealed_details(details) or sealed_version(details ->> ''sealed'') < $2';
    wanted := wanted || ', details';
  end if;
  if p_table = 'contacts' then
    wanted := wanted || ', email_index, slack_index';
    -- A sealed address or handle whose blind index is missing or of an older key version is filled in too.
    picked := picked || ' or (email is not null and coalesce(blind_index_version(email_index), 0) < $2) or (slack_handle is not null and coalesce(blind_index_version(slack_index), 0) < $2)';
  end if;
  if p_table = 'breakdown_rows' then
    wanted := wanted || ', label_index';
    picked := picked || ' or (label_index is null or coalesce(blind_index_version(label_index), 0) < $2)';
  end if;
  if p_table = 'tags' then
    wanted := wanted || ', name_index';
    picked := picked || ' or coalesce(blind_index_version(name_index), 0) < $2';
  end if;
  if p_table = 'remembered_choices' then
    wanted := wanted || ', words_index';
    picked := picked || ' or coalesce(blind_index_version(words_index), 0) < $2';
  end if;
  if p_table = 'whatsapp_links' then
    wanted := wanted || ', wa_index';
    picked := picked || ' or coalesce(blind_index_version(wa_index), 0) < $2';
  end if;
  if p_table = 'webhook_external_ids' then
    -- The hash finds the task again: it is of the Webhook, the system and the external id, under the current key.
    wanted := wanted || ', webhook_id, system, external_hash';
    picked := picked || ' or coalesce(blind_index_version(external_hash), 0) < $2';
  end if;
  return query execute format(
    'select to_jsonb(r) from (select %1$I::text as key%2$s from %3$I where (%4$s) and (%5$s) and not (%1$I::text = any($3)) order by %1$I limit $4) r',
    t.key, wanted, p_table, t.scope, substr(picked, 5)
  ) using p_workspace, p_current, coalesce(p_skip, array[]::text[]), p_limit;
end;
$$;
revoke all on function seal_candidates(uuid, text, integer, text[], integer) from public, anon, authenticated;
