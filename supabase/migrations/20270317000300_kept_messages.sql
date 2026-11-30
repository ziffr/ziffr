-- Kept Messages (spec 0077, "Capture"; GLOSSARY: Kept Message; ticket #1549): a Quick add that recorded nothing,
-- because no Metric fitted or a choice is still to be made, waits for its sender for 7 days. It is that person's alone,
-- in one Workspace. The words are theirs, sealed with the Workspace Key (spec 0028). Written and read by the core only
-- (service role, packages/core/src/kept-messages.ts): Row Level Security is on with no policy, and no browser role has a
-- grant. It goes after 7 days, on request, with the person's place in the Workspace, their person row and the
-- Workspace; a Workspace Export holds none. Adds only.
create table kept_messages (
  -- Made by the core before the row is written: the words are sealed for it.
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  -- The way the message came.
  way text not null check (way in ('slack', 'telegram', 'mail', 'web_form')),
  -- At most 500 characters, which the core checks; sealed they are longer.
  words text not null check (char_length(words) between 1 and 4000),
  -- The places, from 0, of the values of the message that were sent since: they are never sent a second time from here.
  done_parts smallint[] not null default '{}' check (cardinality(done_parts) <= 10),
  -- Set while the sender is finishing it, so that two requests at once record its value once.
  claimed_at timestamptz,
  kept_at timestamptz not null default now()
);
create index kept_messages_own on kept_messages (workspace_id, person_id, kept_at desc);
create index kept_messages_person on kept_messages (person_id);
create index kept_messages_kept_at on kept_messages (kept_at);

alter table kept_messages enable row level security;
revoke all on table kept_messages from public, anon, authenticated;
-- The demo's guard refuses a visitor's write, as on every table that has a workspace_id.
select attach_demo_guard('public.kept_messages');
insert into demo_closed_tables (table_name, reason) values
  ('kept_messages', 'Quick add is off in the demo (spec 0077).')
on conflict (table_name) do nothing;

-- Erasing a person (spec 0071) deletes their rows.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('kept_messages', 'person_id', 'erased', 'row');

-- Notes values of a Kept Message as sent, in one statement, so that two choices made at once are both noted.
create function note_kept_parts(p_id uuid, p_parts smallint[]) returns smallint[]
language sql security definer set search_path = public as $$
  update kept_messages set done_parts = array(select distinct x from unnest(done_parts || p_parts) as x order by x)
  where id = p_id returning done_parts;
$$;
revoke all on function note_kept_parts(uuid, smallint[]) from public, anon, authenticated;
grant execute on function note_kept_parts(uuid, smallint[]) to service_role;

-- Removed from the Workspace (neither a membership nor a Contact left there): the person's Kept Messages there are
-- deleted, so that a new invitation brings none back.
create function end_kept_messages() returns trigger language plpgsql security definer set search_path = public as $$
declare person text := coalesce(to_jsonb(old) ->> 'user_id', to_jsonb(old) ->> 'person_id');
begin
  delete from kept_messages k where k.workspace_id = old.workspace_id and k.person_id = person
    and not exists (select 1 from memberships m where m.workspace_id = old.workspace_id and m.user_id = person)
    and not exists (select 1 from contacts t where t.workspace_id = old.workspace_id and t.person_id = person);
  return old;
end $$;
revoke all on function end_kept_messages() from public, anon, authenticated;
create trigger memberships_end_kept_messages after delete on memberships for each row execute function end_kept_messages();
create trigger contacts_end_kept_messages after delete on contacts for each row execute function end_kept_messages();

-- The sealing job, the key change and their counts learn the new table: the two functions as they were, with
-- kept_messages added (seal_candidates needs no change: there is no blind index).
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
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages'] loop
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
