-- A Practice Workspace shares the monthly WhatsApp count of the Workspace whose connection it borrows (spec 0063): it has
-- no cap of its own, so counting under its own id would hand its person a second allowance on the same number.
create or replace function whatsapp_counted_under(p_workspace uuid) returns uuid language sql stable security definer set search_path = public as $$
  select coalesce((select home_workspace_id from practice_ways where workspace_id = p_workspace and way = 'whatsapp'), p_workspace);
$$;
revoke execute on function whatsapp_counted_under(uuid) from public, anon, authenticated;
grant execute on function whatsapp_counted_under(uuid) to service_role;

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
  perform pg_advisory_xact_lock(hashtext('whatsapp-workspace:' || whatsapp_counted_under(p_workspace)::text));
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
  select sent into counted from whatsapp_month_counts where workspace_id = whatsapp_counted_under(p_workspace) and month = m;
  if coalesce(counted, 0) >= p_cap then
    if did is not null then update deliveries set not_before = now() + interval '1 hour' where id = did; end if;
    return jsonb_build_object('r', 'cap');
  end if;
  if did is not null then
    update deliveries set mail_state = 'sending', last_attempt_at = now(), not_before = null where id = did and mail_state = 'queued';
    if not found then return jsonb_build_object('r', 'gone'); end if;
  end if;
  insert into whatsapp_month_counts (workspace_id, month, sent) values (whatsapp_counted_under(p_workspace), m, 1)
    on conflict (workspace_id, month) do update set sent = whatsapp_month_counts.sent + 1;
  insert into whatsapp_sends (delivery_id, workspace_id, recipient_mark, sender_id) values (did, p_workspace, p_recipient, sender) returning id into sid;
  return jsonb_build_object('r', 'ok', 'id', sid);
end $$;

create or replace function give_back_whatsapp_send(p_send bigint) returns void language plpgsql security definer set search_path = public as $$
declare s record;
begin
  delete from whatsapp_sends where id = p_send returning workspace_id, sent_at into s;
  if not found then return; end if;
  update whatsapp_month_counts set sent = greatest(sent - 1, 0)
    where workspace_id = whatsapp_counted_under(s.workspace_id) and month = (date_trunc('month', s.sent_at at time zone 'utc'))::date;
end $$;

create or replace function claim_whatsapp_cap_notice(p_workspace uuid) returns boolean language plpgsql security definer set search_path = public as $$
declare m date := (date_trunc('month', now() at time zone 'utc'))::date;
begin
  insert into whatsapp_month_counts (workspace_id, month, sent) values (whatsapp_counted_under(p_workspace), m, 0) on conflict (workspace_id, month) do nothing;
  update whatsapp_month_counts set cap_told_at = now() where workspace_id = whatsapp_counted_under(p_workspace) and month = m and cap_told_at is null;
  return found;
end $$;
