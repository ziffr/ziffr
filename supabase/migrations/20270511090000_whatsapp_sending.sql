-- Sending by WhatsApp (spec 0075, ticket 5; GLOSSARY: Connector, Delivery, Source, Workspace). A WhatsApp Delivery uses the
-- queue every real Connector uses (mail_state, attempts, waits); a sent one keeps Meta's message id, so a reply to it
-- finds it again (ticket 6). Every message that goes out is counted for the calendar month of its Workspace, and claimed
-- under locks in the database, so neither parallel sends nor many Deliveries pass the limits.

alter table deliveries add column if not exists whatsapp_message_id text check (char_length(whatsapp_message_id) between 1 and 300);
create unique index if not exists deliveries_whatsapp_message on deliveries (workspace_id, whatsapp_message_id) where whatsapp_message_id is not null;

-- Answers by WhatsApp arrive as the Source "whatsapp". A Metric that already takes answers by Slack, Telegram or email
-- takes them by WhatsApp too; one kept to the web form or the API stays. New Metrics take it from the core.
do $$
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  update metrics set sources = array_append(sources, 'whatsapp')
    where ('slack' = any(sources) or 'mail' = any(sources) or 'telegram' = any(sources)) and not ('whatsapp' = any(sources));
  perform set_config('ziffr.demo_seed', 'off', true);
end $$;

-- Why the last send failed, in plain words: the connection's checklist shows it as the "last send" item.
alter table whatsapp_connections add column last_send_error text check (char_length(last_send_error) <= 400);

-- Every WhatsApp message that goes out is a row here. The recipient is the mark of the account (a keyed hash, nothing
-- to read back), the sender the person who caused it (none for Ziffr's own messages).
create table whatsapp_sends (
  id bigint generated always as identity primary key,
  delivery_id bigint references deliveries(id) on delete set null,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  recipient_mark text not null check (char_length(recipient_mark) between 1 and 200),
  sender_id text references profiles(id) on delete set null,
  sent_at timestamptz not null default now()
);
create index whatsapp_sends_workspace on whatsapp_sends (workspace_id, sent_at);
create index whatsapp_sends_recipient on whatsapp_sends (workspace_id, recipient_mark, sent_at);
create index whatsapp_sends_sender on whatsapp_sends (sender_id, sent_at);
create index whatsapp_sends_sent on whatsapp_sends (sent_at);
alter table whatsapp_sends enable row level security;
revoke all on table whatsapp_sends from public, anon, authenticated;

-- Messages counted for a Workspace in a calendar month (UTC), and whether its Owners and Admins were told it reached the cap.
create table whatsapp_month_counts (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  month date not null,
  sent integer not null default 0 check (sent >= 0),
  cap_told_at timestamptz,
  primary key (workspace_id, month)
);
alter table whatsapp_month_counts enable row level security;
revoke all on table whatsapp_month_counts from public, anon, authenticated;

select attach_demo_guard('public.whatsapp_sends');
select attach_demo_guard('public.whatsapp_month_counts');
insert into demo_closed_tables (table_name, reason) values
  ('whatsapp_sends', 'The demo sends no real WhatsApp message; it plays WhatsApp in the Outbox (spec 0075).'),
  ('whatsapp_month_counts', 'The demo sends no real WhatsApp message; it plays WhatsApp in the Outbox (spec 0075).')
  on conflict (table_name) do nothing;

-- The inventory of what holds a person (spec 0071): who caused a send is history that stays; the mark is a hash of the
-- account, as a Contact's confirmation keeps.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('whatsapp_sends', 'sender_id', 'kept', null),
  ('whatsapp_sends', 'recipient_mark', 'not_a_person', null);

-- Claims one message. 'ok' when claimed (counted for the month, the Delivery, if any, set to sending); 'wait' when a limit
-- of recipient or sender is reached (the Delivery's not_before set, attempts untouched); 'cap' when the Workspace is at its
-- monthly cap (the Delivery waits an hour); 'gone' when the Delivery is not a queued WhatsApp Delivery any more. A message
-- with no Delivery (a confirmation to a chat) passes null.
create or replace function claim_whatsapp_send(p_workspace uuid, p_delivery bigint, p_recipient text, p_per_recipient int, p_per_sender int, p_cap int, p_max_attempts int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare did bigint;
declare sender text;
declare wait interval;
declare m date := (date_trunc('month', now() at time zone 'utc'))::date;
declare counted int;
declare sid bigint;
begin
  if p_recipient is null or p_workspace is null then return jsonb_build_object('r', 'gone'); end if;
  if p_delivery is not null then
    select id, sender_id into did, sender from deliveries where id = p_delivery and workspace_id = p_workspace and connector = 'whatsapp' and mail_state = 'queued' and attempts < p_max_attempts;
    if not found then return jsonb_build_object('r', 'gone'); end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('whatsapp-workspace:' || p_workspace::text));
  perform pg_advisory_xact_lock(hashtext('whatsapp-recipient:' || p_workspace::text || ':' || p_recipient));
  if sender is not null then perform pg_advisory_xact_lock(hashtext('whatsapp-sender:' || sender)); end if;
  wait := case
    when (select count(*) from whatsapp_sends where workspace_id = p_workspace and recipient_mark = p_recipient and sent_at > now() - interval '1 hour') >= p_per_recipient then interval '15 minutes'
    when sender is not null and (select count(*) from whatsapp_sends where sender_id = sender and sent_at > now() - interval '24 hours') >= p_per_sender then interval '1 hour'
    else null end;
  if wait is not null then
    if did is not null then update deliveries set not_before = now() + wait where id = did; end if;
    return jsonb_build_object('r', 'wait');
  end if;
  select sent into counted from whatsapp_month_counts where workspace_id = p_workspace and month = m;
  if coalesce(counted, 0) >= p_cap then
    if did is not null then update deliveries set not_before = now() + interval '1 hour' where id = did; end if;
    return jsonb_build_object('r', 'cap');
  end if;
  if did is not null then
    update deliveries set mail_state = 'sending', last_attempt_at = now(), not_before = null where id = did and mail_state = 'queued';
    if not found then return jsonb_build_object('r', 'gone'); end if;
  end if;
  insert into whatsapp_month_counts (workspace_id, month, sent) values (p_workspace, m, 1)
    on conflict (workspace_id, month) do update set sent = whatsapp_month_counts.sent + 1;
  insert into whatsapp_sends (delivery_id, workspace_id, recipient_mark, sender_id) values (did, p_workspace, p_recipient, sender) returning id into sid;
  return jsonb_build_object('r', 'ok', 'id', sid);
end $$;

-- Takes a claim back when Meta did not take the message: the row goes and the month's count drops by one.
create or replace function give_back_whatsapp_send(p_send bigint) returns void language plpgsql security definer set search_path = public as $$
declare s record;
begin
  delete from whatsapp_sends where id = p_send returning workspace_id, sent_at into s;
  if not found then return; end if;
  update whatsapp_month_counts set sent = greatest(sent - 1, 0)
    where workspace_id = s.workspace_id and month = (date_trunc('month', s.sent_at at time zone 'utc'))::date;
end $$;

-- True for the first caller in a calendar month: the Owners and Admins are told once that the cap is reached.
create or replace function claim_whatsapp_cap_notice(p_workspace uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare m date := (date_trunc('month', now() at time zone 'utc'))::date;
begin
  insert into whatsapp_month_counts (workspace_id, month, sent) values (p_workspace, m, 0) on conflict (workspace_id, month) do nothing;
  update whatsapp_month_counts set cap_told_at = now() where workspace_id = p_workspace and month = m and cap_told_at is null;
  return found;
end $$;

revoke execute on function claim_whatsapp_send(uuid, bigint, text, int, int, int, int) from public, anon, authenticated;
revoke execute on function give_back_whatsapp_send(bigint) from public, anon, authenticated;
revoke execute on function claim_whatsapp_cap_notice(uuid) from public, anon, authenticated;
grant execute on function claim_whatsapp_send(uuid, bigint, text, int, int, int, int) to service_role;
grant execute on function give_back_whatsapp_send(bigint) to service_role;
grant execute on function claim_whatsapp_cap_notice(uuid) to service_role;
