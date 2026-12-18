-- Ask Ziffr on WhatsApp (spec 0119, ticket 6): the one line an account that is not linked gets ("I do not know you yet") has a
-- small daily budget of its own per Workspace and is not counted for the month. Without it, numbers nobody linked could use
-- up the monthly cap (default 500) that Prompts and real answers need. When the budget is used up nothing is sent.
alter table whatsapp_sends add column stranger boolean not null default false;
create index whatsapp_sends_stranger on whatsapp_sends (workspace_id, sent_at) where stranger;

-- Claims one stranger line: at most p_per_recipient an hour to one number and p_per_day a day for the Workspace; never counted
-- for the month and never held by the cap. 'ok' with the row, or 'wait' (silent: the caller sends nothing).
create or replace function claim_whatsapp_stranger_send(p_workspace uuid, p_recipient text, p_per_recipient int, p_per_day int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare sid bigint;
begin
  if p_recipient is null or p_workspace is null then return jsonb_build_object('r', 'gone'); end if;
  perform pg_advisory_xact_lock(hashtext('whatsapp-stranger:' || p_workspace::text));
  if (select count(*) from whatsapp_sends where workspace_id = p_workspace and recipient_mark = p_recipient and sent_at > now() - interval '1 hour') >= p_per_recipient
    or (select count(*) from whatsapp_sends where workspace_id = p_workspace and stranger and sent_at > now() - interval '24 hours') >= p_per_day then
    return jsonb_build_object('r', 'wait');
  end if;
  insert into whatsapp_sends (workspace_id, recipient_mark, stranger) values (p_workspace, p_recipient, true) returning id into sid;
  return jsonb_build_object('r', 'ok', 'id', sid);
end $$;

-- Taking a claim back: a stranger line was never counted for the month, so only the row goes.
create or replace function give_back_whatsapp_send(p_send bigint) returns void language plpgsql security definer set search_path = public as $$
declare s record;
begin
  delete from whatsapp_sends where id = p_send returning workspace_id, sent_at, stranger into s;
  if not found or s.stranger then return; end if;
  update whatsapp_month_counts set sent = greatest(sent - 1, 0)
    where workspace_id = s.workspace_id and month = (date_trunc('month', s.sent_at at time zone 'utc'))::date;
end $$;

revoke execute on function claim_whatsapp_stranger_send(uuid, text, int, int) from public, anon, authenticated;
grant execute on function claim_whatsapp_stranger_send(uuid, text, int, int) to service_role;
