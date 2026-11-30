-- What a Trial Workspace has sent stays counted when it is deleted (spec 0072; GLOSSARY: Trial Workspace, Trial
-- Limit). A trial may hold three Workspaces and deleting one frees its place, so counts that went with the Workspace
-- would let a person delete and make again to send without end. The spec's limits are unchanged.

-- One send of a deleted Workspace, or one day's Webhook sends. No names or addresses: the address only as a hash, the
-- sender only as the person's id, both for the daily limits per address and per sender. Kept for two days at most. Only
-- the service role reads or writes it: no policies, so the public keys see nothing.
create table trial_spent (
  id bigint generated always as identity primary key,
  trial uuid not null,
  kind text not null check (kind in ('invitation', 'message', 'webhook')),
  spent_at timestamptz not null,
  n int not null default 1 check (n > 0),
  sender text,
  address_hash text
);
create index trial_spent_trial on trial_spent (trial, kind, spent_at);
create index trial_spent_kind on trial_spent (kind, spent_at);
alter table trial_spent enable row level security;

-- Runs before the rows go with the Workspace, whatever deletes it.
create function keep_trial_spent() returns trigger
language plpgsql security definer set search_path = public as $$
declare t uuid := coalesce(old.trial_group, old.id);
begin
  delete from trial_spent where spent_at < now() - interval '48 hours';
  insert into trial_spent (trial, kind, spent_at, sender, address_hash)
    select t, 'invitation', e.sent_at, e.sent_by, encode(sha256(convert_to(e.address_key, 'UTF8')), 'hex')
    from invitation_emails e where e.workspace_id = old.id and e.in_trial and e.sent_at > now() - interval '24 hours';
  insert into trial_spent (trial, kind, spent_at)
    select t, 'message', s.sent_at from trial_sends s where s.workspace_id = old.id and s.sent_at > now() - interval '24 hours';
  if old.trial_ends_at is not null then
    insert into trial_spent (trial, kind, spent_at, n)
      select t, 'webhook', d.day::timestamp at time zone 'utc', d.n from webhook_send_days d
      where d.workspace_id = old.id and d.day = (now() at time zone 'utc')::date and d.n > 0;
  end if;
  return old;
end $$;
create trigger workspaces_keep_trial_spent before delete on workspaces
  for each row execute function keep_trial_spent();

-- What deleted Workspaces of this Workspace's trial sent since a moment; 0 outside a trial. It counts against every
-- Workspace of that trial, so the one made in a freed place cannot start from nothing.
create function trial_spent_since(p_workspace uuid, p_kind text, p_since timestamptz) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(s.n), 0)::int from trial_spent s join workspaces w on s.trial = coalesce(w.trial_group, w.id)
  where w.id = p_workspace and w.trial_ends_at is not null and s.kind = p_kind and s.spent_at >= p_since
$$;
revoke execute on function trial_spent_since(uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function trial_spent_since(uuid, text, timestamptz) to service_role;

-- claim_trial_send as it was, counting what deleted Workspaces of the trial sent.
create or replace function claim_trial_send(p_id bigint, p_per_day int)
returns text language plpgsql security definer set search_path = public as $$
declare ws uuid;
begin
  if p_per_day is null or p_per_day < 1 then raise exception 'trial limit out of range'; end if;
  select d.workspace_id into ws from deliveries d join workspaces w on w.id = d.workspace_id
    where d.id = p_id and d.mail_state = 'queued' and w.trial_ends_at is not null;
  if not found then
    return case when exists (select 1 from deliveries where id = p_id and mail_state = 'queued') then 'ok' else 'gone' end;
  end if;
  perform pg_advisory_xact_lock(hashtext('trial-sends:' || ws::text));
  if exists (select 1 from trial_sends where delivery_id = p_id) then return 'ok'; end if;
  if (select count(*) from trial_sends where workspace_id = ws and sent_at > now() - interval '24 hours')
     + trial_spent_since(ws, 'message', now() - interval '24 hours') >= p_per_day then
    update deliveries set not_before = now() + interval '1 hour' where id = p_id;
    return 'wait';
  end if;
  insert into trial_sends (delivery_id, workspace_id) values (p_id, ws);
  return 'ok';
end $$;
revoke execute on function claim_trial_send(bigint, int) from public, anon, authenticated;
grant execute on function claim_trial_send(bigint, int) to service_role;

-- claim_invitation_email as it was, counting what deleted Trial Workspaces sent: against their trial's day, the day of
-- all trials, the address and the sender.
create or replace function claim_invitation_email(p_invitation bigint, p_sender text, p_address_key text, p_per_workspace int, p_per_address int, p_per_sender int)
returns text language plpgsql security definer set search_path = public as $$
declare inv record; ends timestamptz; lim trial_limits;
begin
  if p_sender is null or p_address_key is null then return 'used'; end if;
  select id, workspace_id, email_sends, email_sent_at, revoked_at, accepted_at, expires_at into inv from invitations where id = p_invitation for update;
  if not found or inv.revoked_at is not null or inv.accepted_at is not null or inv.expires_at < now() or inv.email_sends >= 3
     or (inv.email_sent_at is not null and inv.email_sent_at > now() - interval '1 minute') then
    return 'used';
  end if;
  select trial_ends_at into ends from workspaces where id = inv.workspace_id;
  if ends is not null and ends <= now() then return 'used'; end if;
  perform pg_advisory_xact_lock(hashtext('invitation-address:' || p_address_key));
  perform pg_advisory_xact_lock(hashtext('invitation-workspace:' || inv.workspace_id::text));
  perform pg_advisory_xact_lock(hashtext('invitation-sender:' || p_sender));
  if ends is not null then
    -- One lock for all trials, always taken last, so no two sends can pass the shared number together.
    perform pg_advisory_xact_lock(hashtext('invitation-trials'));
    lim := trial_limit_numbers();
    if (select count(*) from invitation_emails where workspace_id = inv.workspace_id and sent_at > now() - interval '24 hours')
       + trial_spent_since(inv.workspace_id, 'invitation', now() - interval '24 hours') >= lim.invitations_per_day then
      raise exception using errcode = 'ZF436', message = 'invitations_per_trial_day';
    end if;
    if (select count(*) from invitation_emails where in_trial and sent_at > now() - interval '24 hours')
       + (select count(*) from trial_spent where kind = 'invitation' and spent_at > now() - interval '24 hours') >= lim.invitations_all_per_day then
      raise exception using errcode = 'ZF436', message = 'invitations_all_trials_day';
    end if;
  end if;
  -- A stopped address is answered as the daily limit is, and only after every other rule has had its say, so nothing the
  -- inviter can see (the trial's limit, the resend rules, the answer) tells a stopped address from any other. A stop
  -- committed before this check is honoured; an email already claimed and being sent may still arrive.
  if exists (select 1 from invitation_stops where address_key = p_address_key) then return 'limit'; end if;
  if (select count(*) from invitation_emails where workspace_id = inv.workspace_id and sent_at > now() - interval '24 hours') >= p_per_workspace
     or (select count(*) from invitation_emails where address_key = p_address_key and sent_at > now() - interval '24 hours')
        + (select count(*) from trial_spent where kind = 'invitation' and address_hash = encode(sha256(convert_to(p_address_key, 'UTF8')), 'hex') and spent_at > now() - interval '24 hours') >= p_per_address
     or (select count(*) from invitation_emails where sent_by = p_sender and sent_at > now() - interval '24 hours')
        + (select count(*) from trial_spent where kind = 'invitation' and sender = p_sender and spent_at > now() - interval '24 hours') >= p_per_sender then
    return 'limit';
  end if;
  insert into invitation_emails (invitation_id, workspace_id, sent_by, address_key, in_trial) values (inv.id, inv.workspace_id, p_sender, p_address_key, ends is not null);
  update invitations set email_sends = email_sends + 1, email_sent_at = now(), email_error = null where id = inv.id;
  return 'ok';
end $$;
revoke execute on function claim_invitation_email(bigint, text, text, int, int, int) from public, anon, authenticated;
grant execute on function claim_invitation_email(bigint, text, text, int, int, int) to service_role;

-- The two Webhook slots as they were, with the day's cap lowered by what deleted Workspaces of the trial sent today.
create or replace function take_webhook_send_slot(p_workspace uuid, p_cap int) returns boolean
language plpgsql security definer set search_path = public as $$
declare got int; cap int;
begin
  cap := p_cap - trial_spent_since(p_workspace, 'webhook', (now() at time zone 'utc')::date::timestamp at time zone 'utc');
  if cap < 1 then return false; end if;
  insert into webhook_send_days (workspace_id, day, n) values (p_workspace, (now() at time zone 'utc')::date, 1)
  on conflict (workspace_id, day) do update set n = webhook_send_days.n + 1 where webhook_send_days.n < cap
  returning n into got;
  return got is not null;
end $$;
revoke execute on function take_webhook_send_slot(uuid, int) from public, anon, authenticated;
grant execute on function take_webhook_send_slot(uuid, int) to service_role;

create or replace function take_personal_webhook_send_slot(p_workspace uuid, p_person text, p_person_cap int, p_workspace_cap int) returns boolean
language plpgsql security definer set search_path = public as $$
declare d date := (now() at time zone 'utc')::date; mine int; ours int; cap int;
begin
  perform pg_advisory_xact_lock(hashtext('webhook-slots:' || p_workspace::text));
  cap := p_workspace_cap - trial_spent_since(p_workspace, 'webhook', d::timestamp at time zone 'utc');
  select n into mine from webhook_person_send_days where workspace_id = p_workspace and person_id = p_person and day = d;
  select n into ours from webhook_send_days where workspace_id = p_workspace and day = d;
  if coalesce(mine, 0) >= p_person_cap or coalesce(ours, 0) >= cap then return false; end if;
  -- The Workspace's day is also taken by sends of Workspace Webhooks, which take no lock: the guarded update keeps the cap exact.
  -- Taken first; the person's own count is only ever raised here, under the lock, so it cannot fail after it.
  insert into webhook_send_days (workspace_id, day, n) values (p_workspace, d, 1)
    on conflict (workspace_id, day) do update set n = webhook_send_days.n + 1 where webhook_send_days.n < cap
    returning n into ours;
  if ours is null then return false; end if;
  insert into webhook_person_send_days (workspace_id, person_id, day, n) values (p_workspace, p_person, d, 1)
    on conflict (workspace_id, person_id, day) do update set n = webhook_person_send_days.n + 1;
  return true;
end $$;
revoke execute on function take_personal_webhook_send_slot(uuid, text, int, int) from public, anon, authenticated;
grant execute on function take_personal_webhook_send_slot(uuid, text, int, int) to service_role;
