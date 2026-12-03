-- Release Lists (spec 0081, ticket #1709; GLOSSARY: Release List, Release, Recipient): lists of Metrics that an Owner tells
-- named Recipients about, and the Releases the Owner publishes. Service role only: row level security stays on with no
-- policies and nothing is granted to anon or authenticated; who may do what is decided in the core (ee/release-lists).
-- A Release is a copy of a number as the Owner published it, so a value that changes later reaches nobody until the Owner
-- publishes again. A Workspace's demo never has any of these rows; each table carries the demo guard anyway.
-- Words and numbers are sealed with the Workspace Key like every other (spec 0028; packages/core/src/sealed-columns.ts):
-- a list's name, a Recipient's address, a Release's Metric name, reason, withdrawal reason and value. The core makes the
-- row's id first and seals for it (sealRow), so the sealed text columns are longer than what a person may type and their
-- checks below are wider; the length of what a person typed is checked in the core (ee/release-lists).
create table release_lists (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  -- The Owner the list belongs to: an Owner sees only their own lists.
  owner_id text not null references profiles(id) on delete cascade,
  -- Sealed (see above): at most 120 characters typed.
  name text not null check (char_length(name) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index release_lists_owner on release_lists (workspace_id, owner_id);

-- A Metric in a list, in a fixed order (`position` counts up from 1 and is never reused). One Metric may be in several lists.
create table release_list_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  list_id uuid not null references release_lists(id) on delete cascade,
  metric_id integer not null references metrics(id) on delete cascade,
  position integer not null check (position >= 1),
  added_by text references profiles(id) on delete set null,
  added_at timestamptz not null default now(),
  unique (list_id, metric_id),
  unique (list_id, position)
);
create index release_list_items_metric on release_list_items (metric_id);

-- Who a list tells, by email address. This ticket only reads them (to name who would gain access when a Metric is added);
-- inviting, revoking and the Recipient's own view come with the publisher domain and the Recipient reader.
create table release_list_recipients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  list_id uuid not null references release_lists(id) on delete cascade,
  -- Sealed. `address_hash` is the hex SHA-256 of the mailbox the address reaches (mailboxKey in the core), so that erasing a
  -- person with this address finds the row without opening any sealed text; the mailbox itself is not kept unsealed.
  email text not null check (char_length(email) between 3 and 4000),
  address_hash text not null check (char_length(address_hash) = 64),
  status text not null check (status in ('pending', 'active', 'revoked', 'erased')),
  created_at timestamptz not null default now()
);
create index release_list_recipients_list on release_list_recipients (list_id);
create index release_list_recipients_address on release_list_recipients (address_hash);

-- One published version of one number in one list. Never edited: the trigger below refuses every change but withdrawing it
-- (once), the Metric row really being deleted (metric_id becomes null), a person's erasure (published_by or withdrawn_by
-- become null) and sealing (the re-encryption job writes a sealed text for the same words, or the value into value_sealed).
-- Nor is a Release deleted by hand: it goes only with its list, which goes with its Owner or its Workspace.
create table releases (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  list_id uuid not null references release_lists(id) on delete cascade,
  metric_id integer references metrics(id) on delete set null,
  -- 1, 2, 3 ... per Metric and list.
  version integer not null check (version >= 1),
  -- What was published: the Metric as it was named then, and the value of its latest period.
  metric_name text not null,  -- sealed
  unit text not null default '',
  format text not null,
  decimals integer not null default 0,
  period_start date not null,
  -- The value is sealed into value_sealed (text) and left empty here, as numbers are everywhere (SEALED_NUMBERS); a
  -- Workspace without a key keeps it here.
  value numeric,
  value_sealed text,
  -- Sealed: at most 500 characters typed.
  reason text not null check (char_length(reason) between 1 and 4000),
  published_by text references profiles(id) on delete set null,
  published_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  withdrawn_by text references profiles(id) on delete set null,
  withdrawn_reason text check (withdrawn_reason is null or char_length(withdrawn_reason) between 1 and 4000),  -- sealed
  unique (list_id, metric_id, version),
  check ((withdrawn_at is null) = (withdrawn_reason is null)),
  check (value is not null or value_sealed is not null)
);
create index releases_list on releases (list_id, metric_id, version);

-- Security definer only so that it may call sealed_format, which no browser role can; it reads nothing else of a row.
create function releases_never_edited() returns trigger language plpgsql security definer set search_path = public as $$
declare sealing_value boolean := coalesce(current_setting('ziffr.sealing_values', true) = 'on', false);
begin
  -- The sealing-values exception guards against code bugs, not against a server holding the Workspace Key.
  -- The Metric's own row going away is the only reason metric_id may be emptied: an update that merely says so is refused.
  -- A sealed text may change only into another sealed text (the re-encryption job moves it to a newer key version, or seals
  -- one written before); any other words are refused. seal_number sets ziffr.sealing_values for the value alone.
  if (new.id, new.workspace_id, new.list_id, new.version, new.unit, new.format, new.decimals, new.period_start, new.published_at)
     is distinct from (old.id, old.workspace_id, old.list_id, old.version, old.unit, old.format, old.decimals, old.period_start, old.published_at)
     or (new.metric_name is distinct from old.metric_name and not coalesce(sealed_format(new.metric_name), false))
     or (new.reason is distinct from old.reason and not coalesce(sealed_format(new.reason), false))
     or ((new.value, new.value_sealed) is distinct from (old.value, old.value_sealed)
         and not (sealing_value and new.value is null and coalesce(sealed_format(new.value_sealed), false)))
     or (new.metric_id is distinct from old.metric_id and not (new.metric_id is null and not exists (select 1 from metrics where id = old.metric_id)))
     or (new.published_by is distinct from old.published_by and new.published_by is not null) then
    raise exception 'A Release cannot be edited.' using errcode = 'P0001';
  end if;
  -- Withdrawing happens once; what it says stays. Only the person behind it may be erased.
  if old.withdrawn_at is not null and (new.withdrawn_at is distinct from old.withdrawn_at
     or (new.withdrawn_reason is distinct from old.withdrawn_reason and not coalesce(sealed_format(new.withdrawn_reason), false))
     or (new.withdrawn_by is distinct from old.withdrawn_by and new.withdrawn_by is not null)) then
    raise exception 'A Release cannot be edited.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function releases_never_edited() from public, anon, authenticated;
create trigger releases_never_edited before update on releases for each row execute function releases_never_edited();

-- Nor is a Release deleted by itself: only with its list (which goes with its Owner or its Workspace). Inside a cascade the
-- list row (or its Workspace) is already gone when this runs; a delete aimed at the Release alone finds the list still there.
create function releases_never_deleted() returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- A Workspace delete cascades to releases and to lists in no fixed order, so the Workspace being gone also lets it through.
  if exists (select 1 from release_lists where id = old.list_id) and exists (select 1 from workspaces where id = old.workspace_id) then
    raise exception 'A Release cannot be deleted.' using errcode = 'P0001';
  end if;
  return old;
end $$;
revoke all on function releases_never_deleted() from public, anon, authenticated;
create trigger releases_never_deleted before delete on releases for each row execute function releases_never_deleted();

create function releases_never_truncated() returns trigger language plpgsql as $$
begin
  raise exception 'Releases cannot be emptied.' using errcode = 'P0001';
end $$;
revoke all on function releases_never_truncated() from public, anon, authenticated;
create trigger releases_never_truncated before truncate on releases for each statement execute function releases_never_truncated();

alter table release_lists enable row level security;
alter table release_list_items enable row level security;
alter table release_list_recipients enable row level security;
alter table releases enable row level security;
revoke all on table release_lists, release_list_items, release_list_recipients, releases from public, anon, authenticated;
select attach_demo_guard('release_lists');
select attach_demo_guard('release_list_items');
select attach_demo_guard('release_list_recipients');
select attach_demo_guard('releases');

-- Erasing a person (spec 0071). OWNER DECISION PENDING: erasing an Owner deletes their lists, and with them every Release
-- they published and the Recipients' access to those (the 'row' treatment of release_lists.owner_id below, as for every
-- table that is only a person's own). A Recipient who relied on a Release loses it. Whether the published record should
-- outlive its Owner (kept, shown as published by a Deleted person) is for the owner to decide; this migration does not.
-- Who added a Metric, who published and who withdrew are emptied, the Release itself stays while its list does. A
-- Recipient's address is erased with the person it belongs to, found by the hash of its mailbox (`address_hash`), as trial_spent is.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('release_lists', 'owner_id', 'erased', 'row'),
  ('release_list_items', 'added_by', 'erased', 'value'),
  ('releases', 'published_by', 'erased', 'value'),
  ('releases', 'withdrawn_by', 'erased', 'value'),
  ('release_list_recipients', 'email', 'erased', 'statement'),
  ('release_list_recipients', 'address_hash', 'erased', 'statement');

-- The demo never has Release Lists: a visitor may not make any, and nothing is seeded.
insert into demo_closed_tables (table_name, reason) values
  ('release_lists', 'Release Lists are for a real Owner and their Recipients; the demo has none (spec 0081).'),
  ('release_list_items', 'Release Lists are for a real Owner and their Recipients; the demo has none (spec 0081).'),
  ('release_list_recipients', 'Release Lists are for a real Owner and their Recipients; the demo has none (spec 0081).'),
  ('releases', 'A Release is the Owner''s published record and is never made in the demo (spec 0081).')
on conflict (table_name) do nothing;

-- erase_person as it was, with Release List Recipients added (the only definition of it so far).
create or replace function erase_person(p_person text, p_address text, p_mailbox text, p_sign_in_key text, p_server_admins text[], p_found jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare who profiles%rowtype; address text; is_admin boolean;
begin
  perform pg_advisory_xact_lock(hashtext('installation:claim'));
  select * into who from profiles where id = p_person for update;
  if not found then return jsonb_build_object('outcome', 'none'); end if;
  -- A Contact belongs to the Workspace that made them. Somebody who signed in on a Contact's row is a person of their own.
  if who.made_up_in is not null
     or (who.erased_at is null and who.auth_user_id is null and (who.contact_workspace is not null or who.role = 'Contact'))
     or exists (select 1 from feeds where person_id = p_person)
     or exists (select 1 from memberships where user_id = p_person and workspace_id = 'd3e00000-0000-4000-8000-000000000001') then
    return jsonb_build_object('outcome', 'not_a_person');
  end if;
  if exists (select 1 from memberships where user_id = p_person) then return jsonb_build_object('outcome', 'member'); end if;
  address := lower(who.email);
  if address is distinct from lower(p_address) then return jsonb_build_object('outcome', 'changed'); end if;
  is_admin := exists (select 1 from installation_admins where person_id = p_person)
    or (who.auth_user_id is not null and coalesce(address = any (p_server_admins), false));
  if is_admin
     and not exists (select 1 from installation_admins where person_id <> p_person)
     and not exists (select 1 from unnest(p_server_admins) a where a is distinct from address)
     and exists (select 1 from profiles where id <> p_person and auth_user_id is not null and made_up_in is null) then
    return jsonb_build_object('outcome', 'only_admin');
  end if;

  perform erase_person_from_versions(p_person, p_found -> 'names');
  if address is not null then
    update intake_log i set sender = x.sender from jsonb_to_recordset(coalesce(p_found -> 'intake', '[]')) x(id bigint, sender text)
      where i.id = x.id and i.sender_id is null;
    -- Also an Invitation sent to another spelling of the same mailbox.
    delete from invitations where lower(email) = address or address_key = p_mailbox;
    delete from share_proposals where lower(recipient_email) = address or recipient_key = p_mailbox;
    delete from invitation_stops where address_key = p_mailbox;
    delete from practice_ways where address_key = p_mailbox or lower(destination) = address;
    update email_sends set address_key = 'deleted-person' where address_key = p_mailbox;
    update invitation_emails set address_key = 'deleted-person' where address_key = p_mailbox;
    update trial_spent set address_hash = null where address_hash = encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex');
    delete from held_replies where address_hash = encode(sha256(convert_to(address, 'UTF8')), 'hex');
    delete from sign_in_requests where address_key = p_sign_in_key;
    -- A Release List's Recipient at this address (spec 0081); the address itself is sealed, the mailbox is not.
    delete from release_list_recipients where address_hash = encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex');
  end if;
  perform erase_person_rows(p_person);
  update profiles set name = 'Deleted person', email = null, phone = null, slack_handle = null, role = '', color = '#8a8f98',
    appearance = 'system', is_owner = false, erased_at = coalesce(erased_at, now())
    where id = p_person;
  return jsonb_build_object('outcome', 'ok', 'auth_user_id', who.auth_user_id);
end $$;

-- The sealing job, the key change and their counts learn the new tables: the two functions as they were, with the three added.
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
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases'] loop
    select * into t from seal_table(tbl);
    foreach c in array t.cols loop
      table_name := tbl; column_name := c;
      extra := case
        when tbl = 'breakdown_rows' then ' or (label_index is null or coalesce(blind_index_version(label_index), 0) < $2)'
        when tbl = 'webhook_external_ids' and c = 'external_id' then ' or coalesce(blind_index_version(external_hash), 0) < $2'
        when tbl = 'tags' then ' or coalesce(blind_index_version(name_index), 0) < $2'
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
