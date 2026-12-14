-- Own PowerPoints (spec 0118, ticket 5; GLOSSARY: Own PowerPoint): the .pptx a person uploads for Ziffr to fill. A row is its
-- uploader's alone: nobody else reads it, an Owner included. Its file name and bytes (as base64 text) are sealed with the
-- Workspace Key (spec 0028). Written and read by the core only (service role, packages/core/src/own-powerpoint.ts): Row
-- Level Security is on with no policy, and no browser role has a grant. It goes with the uploader's person row, with their
-- membership and with the Workspace; a Workspace Export holds none. Adds only.
create table own_powerpoints (
  -- Made by the core before the row is written: name and content are sealed for it.
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  name text not null check (octet_length(name) <= 2000),
  -- At most 20 MiB of file, which the core checks: as base64 and then sealed it is a little under 1.8 times that.
  content text not null check (octet_length(content) <= 38000000),
  -- The size of the file as uploaded.
  bytes integer not null check (bytes between 1 and 20971520),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Sealed bytes do not compress, and trying to takes a large part of the time a write may take.
alter table own_powerpoints alter column content set storage external;
create index own_powerpoints_person on own_powerpoints (person_id, workspace_id);
create index own_powerpoints_workspace on own_powerpoints (workspace_id);

alter table own_powerpoints enable row level security;
revoke all on table own_powerpoints from public, anon, authenticated;
select attach_demo_guard('public.own_powerpoints');
insert into demo_closed_tables (table_name, reason) values
  ('own_powerpoints', 'The demo takes no uploads of a PowerPoint (spec 0118).')
on conflict (table_name) do nothing;
insert into person_references (table_name, column_name, treatment, erasing) values ('own_powerpoints', 'person_id', 'erased', 'row');

-- At most 10 files a person, counted over all their Workspaces, one insert at a time for a person.
create function own_powerpoints_limit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('own_powerpoints ' || new.person_id, 0));
  if (select count(*) from own_powerpoints where person_id = new.person_id) >= 10 then
    raise exception using errcode = 'ZF5P1', message = 'This person has the most Own PowerPoints one may have';
  end if;
  return new;
end $$;
revoke all on function own_powerpoints_limit() from public, anon, authenticated;
create trigger own_powerpoints_limit before insert on own_powerpoints for each row execute function own_powerpoints_limit();

-- Removed from the Workspace or with the account: the person's files there are deleted. A change to Guest keeps them: the
-- core shows a Guest none.
create function end_own_powerpoints() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from own_powerpoints where workspace_id = old.workspace_id and person_id = old.user_id;
  return old;
end $$;
revoke all on function end_own_powerpoints() from public, anon, authenticated;
create trigger memberships_end_own_powerpoints after delete on memberships for each row execute function end_own_powerpoints();

-- Uploaded only by someone who may at that moment; the membership is held while the row is written, so that a removal sent
-- at the same time waits and then deletes this file too. Named to run after the demo's guard.
create function own_powerpoints_member() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform 1 from memberships where workspace_id = new.workspace_id and user_id = new.person_id and role in ('owner', 'admin', 'member') for share;
  if not found then
    raise exception using errcode = 'ZF5P2', message = 'This person may have no Own PowerPoint in this Workspace';
  end if;
  return new;
end $$;
revoke all on function own_powerpoints_member() from public, anon, authenticated;
create trigger zzz_own_powerpoints_member before insert on own_powerpoints for each row execute function own_powerpoints_member();

-- The sealing job writes name and content together, each only if the row still holds what the job read. The content is
-- far too long to be compared as sent, so its digest is.
create function seal_own_powerpoint(p_workspace uuid, p_id uuid, p_was_md5 text, p_content text, p_name_was text, p_name text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(sealed_format(p_content), false) or not coalesce(sealed_format(p_name), false) then
    raise exception 'Not a sealed value';
  end if;
  update own_powerpoints set content = p_content, name = p_name
    where id = p_id and workspace_id = p_workspace and md5(content) = p_was_md5 and name = p_name_was;
  return found;
end $$;
revoke all on function seal_own_powerpoint(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function seal_own_powerpoint(uuid, uuid, text, text, text, text) to service_role;

-- The sealing job, the key change and their counts learn the new table: both functions as they were (spec 0110), with
-- own_powerpoints added.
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
    when 'own_powerpoints' then key := 'id'; cols := array['name', 'content']; scope := 'workspace_id = $1';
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
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records', 'own_powerpoints'] loop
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
