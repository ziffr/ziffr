-- WhatsApp's Meta app and number belong to the Organisation (spec 0112, ticket 6; GLOSSARY: Chat Connection, Organisation,
-- Workspace). Slack did the same in 20270709100000. A hosted Organisation holds one WhatsApp connection: one app, one
-- number; an app or number used by another Organisation is refused. Each Workspace of it switches WhatsApp on for itself
-- (workspaces.whatsapp_used_at). The Installation's implicit Organisation keeps one connection per Workspace as ever.
-- ziffr.demo_seed is set for this transaction because the demo guard watches whatsapp_connections; the demo Workspace has
-- no WhatsApp connection, so no demo row changes.
select set_config('ziffr.demo_seed', 'on', true);

-- 1. The connection: the Organisation of its Workspace, and what its secrets are sealed under. Every existing row is still
-- sealed with its Workspace Key ('workspace'); the core seals it again under the Organisation the first time it opens it
-- (a migration cannot seal).
alter table whatsapp_connections add column organisation_id uuid references organisations(id) on delete cascade;
alter table whatsapp_connections add column secrets_sealed_by text not null default 'workspace' check (secrets_sealed_by in ('workspace', 'organisation'));
update whatsapp_connections c set organisation_id = w.organisation_id from workspaces w where w.id = c.workspace_id;
do $$
declare n integer;
begin
  if exists (select 1 from whatsapp_connections where organisation_id is null) then
    raise exception 'WhatsApp connection without an Organisation: its Workspace has none. Fix the Workspace first.';
  end if;
  select count(*) into n from (select c.organisation_id from whatsapp_connections c join organisations o on o.id = c.organisation_id and not o.implicit group by c.organisation_id having count(*) > 1) x;
  if n > 0 then
    raise exception 'Cannot move the WhatsApp connections to their Organisations: % Organisation(s) hold more than one WhatsApp connection. Disconnect all but one of them in Ziffr (Connectors, Apps, WhatsApp), then run this migration again.', n;
  end if;
end $$;
alter table whatsapp_connections alter column organisation_id set not null;

-- The Organisation of a connection is that of the Workspace it was made from (filled when left out, refused when it
-- differs); a hosted Organisation holds one at a time. The unique indexes on app_id and phone_number_id, which are for the
-- whole Installation, already refuse an app or number that another Organisation (or Workspace) uses.
create function whatsapp_connection_organisation() returns trigger language plpgsql as $f$
declare org uuid;
begin
  select organisation_id into org from workspaces where id = new.workspace_id;
  if new.organisation_id is null then new.organisation_id := org;
  elsif org is distinct from new.organisation_id then
    raise exception 'A WhatsApp connection belongs to the Organisation of the Workspace it was made from.';
  end if;
  if not exists (select 1 from organisations where id = new.organisation_id and implicit) then
    -- One at a time per Organisation, so two connections made together cannot both pass.
    perform pg_advisory_xact_lock(hashtextextended(new.organisation_id::text, 0));
    -- On a move the row being updated is not another connection: it is compared by its old Workspace.
    if exists (select 1 from whatsapp_connections where organisation_id = new.organisation_id and workspace_id <> new.workspace_id and not (tg_op = 'UPDATE' and workspace_id = old.workspace_id)) then
      raise exception 'This Organisation already has a WhatsApp number connected.' using errcode = '23505';
    end if;
  end if;
  return new;
end $f$;
create trigger whatsapp_connection_organisation before insert or update on whatsapp_connections for each row execute function whatsapp_connection_organisation();

-- 2. Which Workspaces use the Organisation's WhatsApp. Set where a connection exists now, so nothing changes for a setup
-- that works today; an Owner or Admin switches it on for their Workspace from now on.
alter table workspaces add column whatsapp_used_at timestamptz;
update workspaces w set whatsapp_used_at = now() where exists (select 1 from whatsapp_connections c where c.workspace_id = w.id);

-- 3. The secrets' seal: those sealed under an Organisation are not for the Workspace Key re-encryption job to take.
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
    else raise exception 'Not a table with sealed columns: %', p_table;
  end case;
end;
$$;
revoke all on function seal_table(text) from public, anon, authenticated;

insert into person_references (table_name, column_name, treatment, erasing) values
  ('whatsapp_connections', 'secrets_sealed_by', 'not_a_person', null),
  ('whatsapp_connections', 'organisation_id', 'not_a_person', null);

-- 4. Moving the connection to another Workspace of the Organisation (the holder is closing or going). A target that still
-- holds a row of its own which is not connected is cleared first; the move itself is one statement, so both happen or neither.
-- Returns whether a row really moved. An active row of the target is never touched (the move then fails and the caller stops).
create function move_whatsapp_connection(p_from uuid, p_to uuid) returns boolean language plpgsql set search_path = public as $f$
declare moved int;
begin
  delete from whatsapp_connections where workspace_id = p_to and status <> 'connected';
  update whatsapp_connections set workspace_id = p_to where workspace_id = p_from and secrets_sealed_by = 'organisation';
  get diagnostics moved = row_count;
  return moved > 0;
end $f$;
revoke execute on function move_whatsapp_connection(uuid, uuid) from public, anon, authenticated;
grant execute on function move_whatsapp_connection(uuid, uuid) to service_role;
