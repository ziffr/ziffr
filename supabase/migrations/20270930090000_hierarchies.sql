-- Hierarchies (GLOSSARY: Hierarchy, Hierarchy Item; spec 0131, ticket #3500): a named tree of items, each place in the tree
-- with the month it starts and, if ended, the last one, so that earlier periods keep their place. A Business feature: the
-- rules are in ee/hierarchies. Numbers, cells and access on items come later and hang on hierarchy_items.id.

create table hierarchies (
  id uuid primary key,
  workspace_id uuid not null references workspaces (id) on delete cascade,
  name text not null, -- sealed
  created_by text references profiles (id) on delete set null,
  version integer not null default 1,
  created_at timestamptz not null default now()
);
create index hierarchies_workspace on hierarchies (workspace_id);

create table hierarchy_items (
  id uuid primary key,
  workspace_id uuid not null references workspaces (id) on delete cascade,
  hierarchy_id uuid not null references hierarchies (id) on delete cascade,
  name text not null, -- sealed
  owner_id text references profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index hierarchy_items_hierarchy on hierarchy_items (hierarchy_id);

create table hierarchy_memberships (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references workspaces (id) on delete cascade,
  hierarchy_id uuid not null references hierarchies (id) on delete cascade,
  item_id uuid not null references hierarchy_items (id) on delete cascade,
  parent_id uuid references hierarchy_items (id) on delete cascade,
  from_month date not null check (extract(day from from_month) = 1),
  last_month date check (extract(day from last_month) = 1 and last_month >= from_month),
  unique (item_id, from_month)
);
create index hierarchy_memberships_hierarchy on hierarchy_memberships (hierarchy_id);

alter table hierarchies enable row level security;
revoke all on table hierarchies from public, anon, authenticated;
select attach_demo_guard('hierarchies');
alter table hierarchy_items enable row level security;
revoke all on table hierarchy_items from public, anon, authenticated;
select attach_demo_guard('hierarchy_items');
alter table hierarchy_memberships enable row level security;
revoke all on table hierarchy_memberships from public, anon, authenticated;
select attach_demo_guard('hierarchy_memberships');

insert into person_references (table_name, column_name, treatment, erasing) values
  ('hierarchies', 'created_by', 'erased', 'value'),
  ('hierarchy_items', 'owner_id', 'erased', 'value');

insert into demo_closed_tables (table_name, reason) values
  ('hierarchies', 'Hierarchies are not part of the demo.'),
  ('hierarchy_items', 'Hierarchies are not part of the demo.'),
  ('hierarchy_memberships', 'Hierarchies are not part of the demo.')
on conflict (table_name) do nothing;

-- One change to a Hierarchy, all or nothing: makes it (p_version 0) or bumps its version after checking nobody changed it
-- meanwhile, adds the new items, and replaces the places of the items named in p_touched with p_places. One change at a
-- time per Workspace, so the caps hold when changes run at once. Names are sealed, so the caller compares them: p_known
-- are the Hierarchies it compared a new name with, and one made since refuses the create.
create or replace function save_hierarchy(p_workspace uuid, p_id uuid, p_name text, p_person text, p_version integer, p_items jsonb, p_touched uuid[], p_places jsonb, p_known uuid[])
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('save_hierarchy'), hashtext(p_workspace::text));
  if p_version = 0 then
    if exists (select 1 from hierarchies where workspace_id = p_workspace and id <> all (p_known)) then
      raise exception 'This Hierarchy changed meanwhile' using errcode = 'ZF4H1';
    end if;
    if (select count(*) from hierarchies where workspace_id = p_workspace) >= 50 then
      raise exception 'Too many Hierarchies' using errcode = 'ZF4H2';
    end if;
    insert into hierarchies (id, workspace_id, name, created_by) values (p_id, p_workspace, p_name, p_person);
  else
    update hierarchies set version = version + 1 where id = p_id and workspace_id = p_workspace and version = p_version;
    if not found then
      raise exception 'This Hierarchy changed meanwhile' using errcode = 'ZF4H1';
    end if;
  end if;
  insert into hierarchy_items (id, workspace_id, hierarchy_id, name, owner_id)
    select i.id, p_workspace, p_id, i.name, i.owner_id from jsonb_to_recordset(p_items) as i(id uuid, name text, owner_id text);
  delete from hierarchy_memberships where hierarchy_id = p_id and item_id = any (p_touched);
  -- The joins keep a place from naming an item of another Hierarchy.
  insert into hierarchy_memberships (workspace_id, hierarchy_id, item_id, parent_id, from_month, last_month)
    select p_workspace, p_id, m.item_id, m.parent_id, m.from_month, m.last_month
    from jsonb_to_recordset(p_places) as m(item_id uuid, parent_id uuid, from_month date, last_month date)
    where exists (select 1 from hierarchy_items i where i.id = m.item_id and i.hierarchy_id = p_id)
      and (m.parent_id is null or exists (select 1 from hierarchy_items p where p.id = m.parent_id and p.hierarchy_id = p_id));
  -- Every item row counts, ended ones too. Raising takes the whole change back.
  if (select count(*) from hierarchy_items where hierarchy_id = p_id) > 1000 then
    raise exception 'Too many items' using errcode = 'ZF4H3';
  end if;
  if (select count(*) from hierarchy_memberships where hierarchy_id = p_id) > 5000 then
    raise exception 'Too many places' using errcode = 'ZF4H4';
  end if;
end;
$$;
revoke all on function save_hierarchy(uuid, uuid, text, text, integer, jsonb, uuid[], jsonb, uuid[]) from public, anon, authenticated;
grant execute on function save_hierarchy(uuid, uuid, text, text, integer, jsonb, uuid[], jsonb, uuid[]) to service_role;

-- A removed Member's Hierarchy Items go to the successor, like everything else they own. As before, plus one line.
create or replace function hand_over(ws uuid, leaving text, successor text, actor_role text, actor_id text default null) returns void
language plpgsql
security definer
set search_path = public
as $$
declare leaving_role text;
begin
  if leaving = successor then raise exception 'the successor must be someone else'; end if;
  select role into leaving_role from memberships where workspace_id = ws and user_id = leaving for update;
  if leaving_role is null then raise exception 'not a member'; end if;
  if leaving_role = 'owner' and actor_role <> 'owner' then raise exception 'only Owners remove an Owner'; end if;
  if not exists (select 1 from memberships where workspace_id = ws and user_id = successor and role <> 'guest') then
    raise exception 'the successor must be a member who can own things';
  end if;
  -- Taking the Metrics for oneself by one's role is remembered on them, in this same step.
  update metrics set owner_id = successor, owner_taken_by = case when successor = actor_id then successor else null end where workspace_id = ws and owner_id = leaving;
  update dashboards set owner_id = successor where workspace_id = ws and owner_id = leaving;
  update widgets set owner_id = successor where workspace_id = ws and owner_id = leaving;
  update decks set owner_id = successor where workspace_id = ws and owner_id = leaving;
  update team_templates set owner_id = successor where workspace_id = ws and owner_id = leaving;
  update themes set owner_id = successor where workspace_id = ws and owner_id = leaving;
  update workflows set owner_id = successor where workspace_id = ws and owner_id = leaving;
  update hierarchy_items set owner_id = successor where workspace_id = ws and owner_id = leaving;
  -- Approvals the person would have given go to the successor, in the same place in the order; an approver who is
  -- then named twice keeps their first place.
  update workflows w set config = jsonb_set(w.config, '{steps}', (
      select coalesce(jsonb_agg(
        case when s.step->>'type' = 'approve' then jsonb_set(s.step, '{approvers}', (
          select coalesce(jsonb_agg(x.who order by x.first), '[]'::jsonb)
          from (
            select a.who, min(a.ord) as first
            from (
              select case when e.val = to_jsonb(leaving) then to_jsonb(successor) else e.val end as who, e.ord
              from jsonb_array_elements(coalesce(s.step->'approvers', '[]'::jsonb)) with ordinality as e(val, ord)
            ) a group by a.who
          ) x))
        else s.step end order by s.n), '[]'::jsonb)
      from jsonb_array_elements(w.config->'steps') with ordinality as s(step, n)))
    where w.workspace_id = ws and jsonb_path_exists(w.config, '$.steps[*].approvers[*] ? (@ == $p)', jsonb_build_object('p', leaving));
  -- Open work waiting on them, and threads they asked, go to the successor.
  update actions set assignee_id = successor where workspace_id = ws and assignee_id = leaving and status in ('open', 'answered');
  update actions set asker_id = successor where workspace_id = ws and asker_id = leaving and status in ('open', 'answered');
  -- What let them act or see ends.
  delete from tokens where workspace_id = ws and (submitter_id = leaving or stands_in_for = leaving);
  update tokens set stand_in_id = null where workspace_id = ws and stand_in_id = leaving;
  delete from shares where workspace_id = ws and user_id = leaving;
  delete from group_members where workspace_id = ws and user_id = leaving;
  delete from analysis_canvas where workspace_id = ws and user_id = leaving;
  delete from delivery_preferences where workspace_id = ws and user_id = leaving;
  update access_keys set revoked_at = now() where workspace_id = ws and created_by = leaving and revoked_at is null;
  update view_links set revoked_at = now() where workspace_id = ws and created_by = leaving and revoked_at is null;
  -- Their own open invitations, and every open invite link of the workspace: a link they kept must not let them back.
  update invitations set revoked_at = now() where workspace_id = ws and revoked_at is null and accepted_at is null and (created_by = leaving or email is null);
  delete from memberships where workspace_id = ws and user_id = leaving;
end $$;

-- The sealed columns of every table, with the two new ones.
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
    'observations', 'observation_history', 'series_values', 'period_states', 'slack_installations', 'tags', 'pack_setup_lines', 'value_notes', 'pack_drafts', 'remembered_choices', 'kept_messages', 'release_lists', 'release_list_recipients', 'releases', 'publisher_domains', 'whatsapp_connections', 'whatsapp_links', 'whatsapp_link_codes', 'raw_records', 'own_powerpoints', 'workspace_model_keys', 'ask_log', 'chat_proposals', 'ask_dialog_turns', 'practice_inbox', 'hierarchies', 'hierarchy_items'] loop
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
