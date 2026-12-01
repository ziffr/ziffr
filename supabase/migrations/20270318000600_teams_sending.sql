-- Sending by Microsoft Teams (spec 0076, ticket #1510; GLOSSARY: Connector, Delivery, Delivery Preference, Source).
-- Teams joins the queue the other real Connectors use: a Delivery and a Delivery Preference may name it, values may come
-- by it (the Source `teams`), and every message that goes out is counted so that limits hold under parallel sends.

alter table deliveries drop constraint if exists deliveries_connector_check;
alter table deliveries add constraint deliveries_connector_check check (connector in ('slack','email','whatsapp','tickets','telegram','teams'));
alter table delivery_preferences drop constraint if exists delivery_preferences_connector_check;
alter table delivery_preferences add constraint delivery_preferences_connector_check check (connector in ('slack','email','whatsapp','tickets','telegram','teams'));
alter table deliveries drop constraint if exists deliveries_answer_source_check;
alter table deliveries add constraint deliveries_answer_source_check check (answer_source in ('slack','mail','telegram','teams','web_form'));
alter table prompts drop constraint if exists prompts_answered_source_check;
alter table prompts add constraint prompts_answered_source_check check (answered_source in ('slack','mail','telegram','teams','web_form','api'));
alter table alerts drop constraint if exists alerts_delivery_check;
alter table alerts add constraint alerts_delivery_check check (delivery in ('usual', 'email', 'slack', 'telegram', 'teams'));
alter table webhook_sends drop constraint if exists webhook_sends_source_type_check;
alter table webhook_sends add constraint webhook_sends_source_type_check
  check (source_type in ('app', 'api', 'mcp', 'email', 'slack', 'telegram', 'teams', 'web_form', 'ticket_system', 'workflow', 'system', 'webhook'));

-- A Metric that takes answers by Slack, Telegram or email takes them by Teams too. New Metrics take it from the core.
do $$
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  update metrics set sources = array_append(sources, 'teams')
    where ('slack' = any(sources) or 'mail' = any(sources) or 'telegram' = any(sources)) and not ('teams' = any(sources));
  perform set_config('ziffr.demo_seed', 'off', true);
end $$;

-- Every Teams message that goes out is a row here, so a send is claimed within limits under locks on the Workspace, the
-- organisation, the account and the person who caused it. The account is "organisation:Teams id"; the row goes with the
-- person it was sent to.
create table teams_sends (
  id bigint generated always as identity primary key,
  delivery_id bigint references deliveries(id) on delete set null,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  tenant_id text not null check (tenant_id ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  recipient_id text not null references profiles(id) on delete cascade,
  recipient_key text not null check (char_length(recipient_key) between 1 and 240),
  sender_id text references profiles(id) on delete set null,
  sent_at timestamptz not null default now()
);
create index teams_sends_workspace on teams_sends (workspace_id, sent_at);
create index teams_sends_tenant on teams_sends (tenant_id, sent_at);
create index teams_sends_recipient on teams_sends (recipient_key, sent_at);
create index teams_sends_person on teams_sends (recipient_id);
create index teams_sends_sender on teams_sends (sender_id, sent_at);
create index teams_sends_delivery on teams_sends (delivery_id);

-- Someone who stopped Prompts and reminders in Teams, per Workspace. The sender asks before every such message.
create table teams_opt_outs (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  opted_out_at timestamptz not null default now(),
  primary key (workspace_id, person_id)
);

alter table teams_sends enable row level security;
revoke all on table teams_sends from public, anon, authenticated;
alter table teams_opt_outs enable row level security;
revoke all on table teams_opt_outs from public, anon, authenticated;

-- The demo sends nothing (spec 0051).
select attach_demo_guard('public.teams_sends');
select attach_demo_guard('public.teams_opt_outs');
insert into demo_closed_tables (table_name, reason) values
  ('teams_sends', 'The demo sends nothing by Microsoft Teams (spec 0076).'),
  ('teams_opt_outs', 'The demo sends nothing by Microsoft Teams, so nobody stops it (spec 0076).')
  on conflict (table_name) do nothing;

-- A Practice Workspace sends nothing by Teams (spec 0063): Teams is no way to oneself, so no allowance names it.
create trigger practice_refuses before insert or update on teams_sends for each row execute function practice_refuses();

-- What erasing one person does with these (spec 0071).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('teams_sends', 'recipient_id', 'erased', 'row'),
  ('teams_sends', 'recipient_key', 'erased', 'statement'),
  ('teams_sends', 'sender_id', 'kept', null),
  ('teams_opt_outs', 'person_id', 'erased', 'row');

-- 'ok' when claimed (and counted); 'wait' when a limit is reached (not_before set, attempts untouched); 'gone' when it
-- is not a queued Teams Delivery with an attempt left, or its Workspace is not connected to that organisation any more.
create function claim_teams_send(p_id bigint, p_tenant text, p_recipient text, p_per_workspace int, p_per_recipient int, p_per_sender int, p_per_tenant_minute int, p_max_attempts int)
returns text language plpgsql security definer set search_path = public as $$
declare d record; org_minute boolean;
begin
  if p_tenant is null or p_recipient is null then return 'gone'; end if;
  select id, workspace_id, recipient_id, sender_id into d from deliveries where id = p_id and connector = 'teams' and mail_state = 'queued' and attempts < p_max_attempts;
  if not found then return 'gone'; end if;
  perform pg_advisory_xact_lock(hashtext('teams-workspace:' || d.workspace_id::text));
  perform pg_advisory_xact_lock(hashtext('teams-tenant:' || p_tenant));
  perform pg_advisory_xact_lock(hashtext('teams-recipient:' || p_recipient));
  if d.sender_id is not null then perform pg_advisory_xact_lock(hashtext('teams-sender:' || d.sender_id)); end if;
  if not exists (select 1 from teams_connections c where c.workspace_id = d.workspace_id and c.tenant_id = p_tenant) then return 'gone'; end if;
  org_minute := (select count(*) from teams_sends where tenant_id = p_tenant and sent_at > now() - interval '1 minute') >= p_per_tenant_minute;
  if org_minute
     or (select count(*) from teams_sends where workspace_id = d.workspace_id and sent_at > now() - interval '24 hours') >= p_per_workspace
     or (select count(*) from teams_sends where recipient_key = p_recipient and sent_at > now() - interval '1 hour') >= p_per_recipient
     or (d.sender_id is not null and (select count(*) from teams_sends where sender_id = d.sender_id and sent_at > now() - interval '24 hours') >= p_per_sender) then
    -- The organisation's minute passes soon; the other limits are waited out like email's.
    update deliveries set not_before = now() + case when org_minute then interval '1 minute' else interval '10 minutes' end where id = d.id;
    return 'wait';
  end if;
  update deliveries set mail_state = 'sending', last_attempt_at = now(), not_before = null where id = d.id and mail_state = 'queued';
  if not found then return 'gone'; end if;
  insert into teams_sends (delivery_id, workspace_id, tenant_id, recipient_id, recipient_key, sender_id)
    values (d.id, d.workspace_id, p_tenant, d.recipient_id, p_recipient, d.sender_id);
  return 'ok';
end $$;
revoke execute on function claim_teams_send(bigint, text, text, int, int, int, int, int) from public, anon, authenticated;
grant execute on function claim_teams_send(bigint, text, text, int, int, int, int, int) to service_role;
