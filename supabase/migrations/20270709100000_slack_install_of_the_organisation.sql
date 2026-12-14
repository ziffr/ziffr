-- The Slack install belongs to the Organisation, the person's link to the account (spec 0112, ticket 2; GLOSSARY: Chat
-- Connection, Current Workspace, Organisation). Adds only; nothing reads the new columns and tables yet (ticket 3 does),
-- so the app behaves as before.
--
-- 1. slack_installations gets organisation_id (backfilled from the installing Workspace; one active installation per
--    Organisation, except in the Installation's implicit one) and token_sealed_by: the
--    token of every existing row is still sealed with its Workspace Key ('workspace'); the core seals it again under the
--    Organisation ('organisation', ZIFFR_SECRETS_KEY with the Organisation as context) the first time it opens it. A
--    migration cannot seal, so it does not try. The row still ends with the Workspace it was made from (later tickets).
-- 2. slack_account_links: who a person is on a Slack team, one row per (Organisation, person, Slack team), folded from slack_links.
--    A Contact has no sign-in and belongs to one Workspace, so a Contact's link stays in slack_links.
-- 3. chat_current_workspaces: the Workspace the next unasked value from a person's chat account goes to, per chat app
--    and team. Only the choice is stored, never the list it is chosen from.
-- No Organisation holds two active Slack installations (owner, 2026-12-11), so there is no choose-one branch: if one ever
-- does, this migration refuses with a message saying which to disconnect.
-- ziffr.demo_seed is set for this transaction because the demo guard watches slack_installations; the demo Workspace has
-- no Slack connection, so no demo row changes. The new tables have no workspace_id and no demo row.
select set_config('ziffr.demo_seed', 'on', true);

-- 1. The installation.
alter table slack_installations add column organisation_id uuid references organisations(id) on delete cascade;
alter table slack_installations add column token_sealed_by text not null default 'workspace' check (token_sealed_by in ('workspace', 'organisation'));
update slack_installations i set organisation_id = w.organisation_id from workspaces w where w.id = i.workspace_id;
do $$
declare n integer;
begin
  if exists (select 1 from slack_installations where organisation_id is null) then
    raise exception 'Slack installation without an Organisation: its Workspace has none. Fix the Workspace first.';
  end if;
  select count(*) into n from (select i.organisation_id from slack_installations i join organisations o on o.id = i.organisation_id and not o.implicit where i.revoked_at is null group by i.organisation_id having count(*) > 1) x;
  if n > 0 then
    raise exception 'Cannot move the Slack installations to their Organisations: % Organisation(s) hold more than one active Slack installation. Disconnect all but one of them in Ziffr (Connectors, Apps, Slack), then run this migration again.', n;
  end if;
end $$;
alter table slack_installations alter column organisation_id set not null;
-- One active Slack team per Organisation, kept by the trigger below (not an index) because the Installation's implicit
-- Organisation, which holds everything on a self-hosted Installation, may hold one Slack team per Workspace as it always has.
-- The Organisation of an installation is that of the Workspace it was made from: filled when left out, refused when it differs.
create function slack_installation_organisation() returns trigger language plpgsql as $f$
declare org uuid;
begin
  if new.workspace_id is not null then
    select organisation_id into org from workspaces where id = new.workspace_id;
    if new.organisation_id is null then new.organisation_id := org;
    elsif org is distinct from new.organisation_id and (tg_op = 'INSERT' or new.organisation_id is distinct from old.organisation_id or new.workspace_id is distinct from old.workspace_id) then
      raise exception 'A Slack installation belongs to the Organisation of the Workspace it was made from.';
    end if;
  end if;
  if new.revoked_at is null and not exists (select 1 from organisations where id = new.organisation_id and implicit) then
    -- One at a time per Organisation, so two connections made together cannot both pass.
    perform pg_advisory_xact_lock(hashtextextended(new.organisation_id::text, 0));
    if exists (select 1 from slack_installations where organisation_id = new.organisation_id and revoked_at is null and workspace_id is distinct from new.workspace_id) then
      raise exception 'This Organisation already has a Slack team connected.' using errcode = '23505';
    end if;
  end if;
  return new;
end $f$;
create trigger slack_installation_organisation before insert or update on slack_installations for each row execute function slack_installation_organisation();

-- The token's seal: a token sealed under its Organisation is not for the Workspace Key re-encryption job to take.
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
    when 'whatsapp_connections' then key := 'workspace_id'; cols := array['app_secret', 'token']; scope := 'workspace_id = $1';
    -- Who is who in WhatsApp (spec 0075): a person's WhatsApp id and number, and a waiting confirmation's account and digits.
    when 'whatsapp_links' then key := 'id'; cols := array['wa_id', 'phone']; scope := 'workspace_id = $1';
    when 'whatsapp_link_codes' then key := 'code_hash'; cols := array['wa_id', 'phone', 'digits']; scope := 'workspace_id = $1';
    else raise exception 'Not a table with sealed columns: %', p_table;
  end case;
end;
$$;
revoke all on function seal_table(text) from public, anon, authenticated;

-- 2. The person's link, one per (Organisation, person) and per (Organisation, Slack user). No workspace_id: no Workspace's
-- listing can reach it. Row Level Security on with no policy and no grant: written and read by the core (service role) only.
create table slack_account_links (
  organisation_id uuid not null references organisations(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  team_id text not null check (team_id ~ '^[A-Z0-9]{3,24}$'),
  slack_user_id text not null check (slack_user_id ~ '^[A-Z0-9]{3,24}$'),
  matched_by text not null check (matched_by in ('email', 'code')),
  email text check (char_length(email) <= 254),
  linked_at timestamptz not null default now(),
  primary key (organisation_id, person_id, team_id)
);
create unique index slack_account_links_user on slack_account_links (organisation_id, team_id, slack_user_id);
alter table slack_account_links enable row level security;
revoke all on table slack_account_links from public, anon, authenticated;

-- Folded from the per-Workspace links: only a member's (a Contact's stays), only on the Slack team the Organisation holds
-- now, the newest per person and then the newest per Slack user. The old rows stay until the code reads the new table. A
-- person or Slack user that loses here gets no email from a migration; the core mails when links change from now on.
insert into slack_account_links (organisation_id, person_id, team_id, slack_user_id, matched_by, email, linked_at)
select organisation_id, person_id, team_id, slack_user_id, matched_by, email, linked_at from (
  select distinct on (organisation_id, team_id, slack_user_id) * from (
    select distinct on (i.organisation_id, l.team_id, l.person_id) i.organisation_id, l.person_id, l.team_id, l.slack_user_id, l.matched_by, l.email, l.linked_at
    from slack_links l
    join workspaces w on w.id = l.workspace_id
    join slack_installations i on i.organisation_id = w.organisation_id and i.revoked_at is null and i.team_id = l.team_id
    where exists (select 1 from memberships m where m.workspace_id = l.workspace_id and m.user_id = l.person_id)
    order by i.organisation_id, l.team_id, l.person_id, l.linked_at desc
  ) per_person
  order by organisation_id, team_id, slack_user_id, linked_at desc
) folded;

-- 3. The Current Workspace. current_workspace_id is a plain id with no foreign key (as default_workspace_id of an
-- Assistant Connection): a key to workspaces would give a way between Workspaces for the embeds. The core checks it
-- against the person's memberships on every read, so a stale one is never used.
create table chat_current_workspaces (
  person_id text not null references profiles(id) on delete cascade,
  app text not null check (app in ('slack', 'telegram', 'teams', 'whatsapp')),
  -- The Slack team; empty where the chat app has no team (Telegram).
  team_key text not null default '' check (team_key = '' or team_key ~ '^[A-Z0-9]{3,24}$'),
  current_workspace_id uuid not null,
  set_at timestamptz not null default now(),
  primary key (person_id, app, team_key)
);
alter table chat_current_workspaces enable row level security;
revoke all on table chat_current_workspaces from public, anon, authenticated;

-- Erasing a person (spec 0071): both tables are the person's own, so their rows go with them.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('slack_account_links', 'person_id', 'erased', 'row'),
  ('slack_account_links', 'email', 'erased', 'statement'),
  ('slack_account_links', 'slack_user_id', 'erased', 'statement'),
  ('slack_account_links', 'matched_by', 'not_a_person', null),
  ('slack_installations', 'token_sealed_by', 'not_a_person', null),
  ('chat_current_workspaces', 'person_id', 'erased', 'row');
