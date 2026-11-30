-- Pack Drafts (spec 0073, ticket 1; GLOSSARY: Pack Draft): a person's drafts end with their membership of the
-- Workspace, and a draft keeps its Pack's name and version beside the document, so that the list opens no document.
-- Adds to 20270303090000, and replaces its sealing functions with ones that know the name.
alter table pack_drafts
  -- The Pack's name, sealed with the Workspace Key like the document it is copied from.
  add column name text check (octet_length(name) <= 2000),
  -- The Pack's version: three numbers, no words.
  add column version text check (version ~ '^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$');

-- Removed from the Workspace (the hand-over deletes the membership) or with the account: the person's drafts there are
-- deleted, as their Personal Webhooks are, so that a new invitation brings none back. A change to Guest keeps them: the
-- core shows a Guest none.
create function end_pack_drafts() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from pack_drafts where workspace_id = old.workspace_id and person_id = old.user_id;
  return old;
end $$;
revoke all on function end_pack_drafts() from public, anon, authenticated;
create trigger memberships_end_pack_drafts after delete on memberships for each row execute function end_pack_drafts();

-- A draft is made only by someone who may have one at that moment. The membership is held while the row is written, so
-- that a removal sent at the same time waits and then deletes this draft too. Named to run after the demo's guard.
create function pack_drafts_member() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform 1 from memberships where workspace_id = new.workspace_id and user_id = new.person_id and role in ('owner', 'admin', 'member') for share;
  if not found then
    raise exception using errcode = 'ZF4Q2', message = 'This person may have no Pack Draft in this Workspace';
  end if;
  return new;
end $$;
revoke all on function pack_drafts_member() from public, anon, authenticated;
create trigger zzz_pack_drafts_member before insert on pack_drafts for each row execute function pack_drafts_member();

-- The sealing job writes the document and the name together, each only if the row still holds what the job read.
drop function seal_pack_draft(uuid, uuid, text, text);
create function seal_pack_draft(p_workspace uuid, p_id uuid, p_was text, p_document text, p_name_was text, p_name text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(sealed_format(p_document), false) or (p_name is not null and not coalesce(sealed_format(p_name), false)) then
    raise exception 'Not a sealed value';
  end if;
  update pack_drafts set document = p_document, name = p_name
    where id = p_id and workspace_id = p_workspace and document = p_was and name is not distinct from p_name_was;
  return found;
end $$;
revoke all on function seal_pack_draft(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function seal_pack_draft(uuid, uuid, text, text, text, text) to service_role;

-- The tables with sealed columns, as in 20270303090000, with a draft's name added.
create or replace function seal_table(p_table text, out key text, out cols text[], out ncols text[], out extra text[], out scope text) language plpgsql immutable as $$
begin
  ncols := array[]::text[];
  extra := array[]::text[];
  case p_table
    when 'thread_messages' then key := 'id'; cols := array['body']; ncols := array['correction_value']; scope := 'workspace_id = $1';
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
    when 'metrics' then key := 'id'; cols := array['description', 'name', 'calculation_note']; ncols := array['target_min', 'target_max']; scope := 'workspace_id = $1';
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
    -- A Pack Draft's document, as exact text, and the Pack's name copied from it (spec 0073).
    when 'pack_drafts' then key := 'id'; cols := array['document', 'name']; scope := 'workspace_id = $1';
    else raise exception 'Not a table with sealed columns: %', p_table;
  end case;
end;
$$;
revoke all on function seal_table(text) from public, anon, authenticated;
