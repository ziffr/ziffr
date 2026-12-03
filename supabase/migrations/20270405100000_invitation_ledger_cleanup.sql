-- Cleanup of the invitation ledgers after spec 0081 (Release Lists).
-- 1. A person's Invitation counts the mails sent to Recipients too, per Workspace and per mailbox, as claim_recipient_invitation
--    already counts both ledgers: the daily limits are shared by every kind of invitation.
-- 2. recipient_invitation_emails survives the deletion of its Workspace (workspace_id is set to null), so creating, inviting and
--    deleting a Workspace again does not reset the daily counts. Nothing reads the column as non-null; the two-day purge deletes by sent_at.
-- 3. The purge inside each claim deletes at most 100 rows it can lock without waiting, so two claims holding different advisory
--    locks cannot deadlock on overlapping deletes.
-- Safe on a database with data: the column only loses NOT NULL and the foreign key is swapped in one step.

alter table recipient_invitation_emails alter column workspace_id drop not null;
alter table recipient_invitation_emails drop constraint recipient_invitation_emails_workspace_id_fkey;
alter table recipient_invitation_emails add constraint recipient_invitation_emails_workspace_id_fkey foreign key (workspace_id) references workspaces(id) on delete set null;

-- claim_invitation_email as it was (20270304000100), also counting the mails to Recipients.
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
  if (select count(*) from invitation_emails where workspace_id = inv.workspace_id and sent_at > now() - interval '24 hours')
        + (select count(*) from recipient_invitation_emails where workspace_id = inv.workspace_id and sent_at > now() - interval '24 hours') >= p_per_workspace
     or (select count(*) from invitation_emails where address_key = p_address_key and sent_at > now() - interval '24 hours')
        + (select count(*) from trial_spent where kind = 'invitation' and address_hash = encode(sha256(convert_to(p_address_key, 'UTF8')), 'hex') and spent_at > now() - interval '24 hours')
        + (select count(*) from recipient_invitation_emails where mailbox_hash = encode(sha256(convert_to(p_address_key, 'UTF8')), 'hex') and sent_at > now() - interval '24 hours') >= p_per_address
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

-- claim_recipient_invitation as it was (20270402100000), with a purge that cannot deadlock.
create or replace function claim_recipient_invitation(p_row jsonb, p_owner text, p_mailbox_hash text, p_stop_key text, p_may_mail boolean, p_cap int, p_per_hour int, p_per_workspace int, p_per_address int)
returns text language plpgsql security definer set search_path = public as $$
declare r release_list_recipients;
begin
  if p_owner is null or p_mailbox_hash is null or p_stop_key is null then return 'hourly'; end if;
  r := jsonb_populate_record(null::release_list_recipients, p_row);
  perform pg_advisory_xact_lock(hashtext('recipient-owner:' || p_owner));
  perform pg_advisory_xact_lock(hashtext('invitation-address:' || p_stop_key));
  perform pg_advisory_xact_lock(hashtext('invitation-workspace:' || r.workspace_id::text));
  delete from recipient_invitation_emails where id in (select id from recipient_invitation_emails where sent_at < now() - interval '2 days' for update skip locked limit 100);
  if exists (select 1 from release_list_recipients where list_id = r.list_id and exact_hash = r.exact_hash and status in ('pending', 'active')) then return 'duplicate'; end if;
  if (select count(*) from recipient_invitation_emails where sent_by = p_owner and sent_at > now() - interval '1 hour') >= p_per_hour then return 'hourly'; end if;
  if p_cap is not null
     and not exists (select 1 from release_list_recipients x join release_lists l on l.id = x.list_id where l.owner_id = p_owner and x.exact_hash = r.exact_hash and x.status in ('pending', 'active'))
     and (select count(distinct x.exact_hash) from release_list_recipients x join release_lists l on l.id = x.list_id where l.owner_id = p_owner and x.status in ('pending', 'active')) >= p_cap then
    return 'cap';
  end if;
  insert into release_list_recipients (id, workspace_id, list_id, email, address_hash, exact_hash, status, invited_by)
    values (r.id, r.workspace_id, r.list_id, r.email, r.address_hash, r.exact_hash, 'pending', r.invited_by);
  if not p_may_mail
     or exists (select 1 from invitation_stops where address_key = p_stop_key)
     or (select count(*) from recipient_invitation_emails where workspace_id = r.workspace_id and sent_at > now() - interval '24 hours')
        + (select count(*) from invitation_emails where workspace_id = r.workspace_id and sent_at > now() - interval '24 hours') >= p_per_workspace
     or (select count(*) from recipient_invitation_emails where mailbox_hash = p_mailbox_hash and sent_at > now() - interval '24 hours')
        + (select count(*) from invitation_emails where address_key = p_stop_key and sent_at > now() - interval '24 hours') >= p_per_address then
    return 'held';
  end if;
  insert into recipient_invitation_emails (workspace_id, sent_by, mailbox_hash) values (r.workspace_id, p_owner, p_mailbox_hash);
  return 'ok';
end $$;
revoke execute on function claim_recipient_invitation(jsonb, text, text, text, boolean, int, int, int, int) from public, anon, authenticated;
grant execute on function claim_recipient_invitation(jsonb, text, text, text, boolean, int, int, int, int) to service_role;

-- claim_release_notice as it was (20270403100000), with a purge that cannot deadlock.
create or replace function claim_release_notice(p_release uuid, p_owner text, p_exact_hash text, p_mailbox_hash text, p_stop_key text, p_floor int, p_per_recipient int, p_per_address int)
returns text language plpgsql security definer set search_path = public as $$
declare rel record; live int; budget int;
begin
  if p_owner is null or p_exact_hash is null or p_mailbox_hash is null or p_stop_key is null then return 'gone'; end if;
  select r.id, r.workspace_id, r.list_id, r.withdrawn_at into rel from releases r join release_lists l on l.id = r.list_id where r.id = p_release and l.owner_id = p_owner;
  if not found or rel.withdrawn_at is not null then return 'gone'; end if;
  perform pg_advisory_xact_lock(hashtext('notice-owner:' || p_owner));
  perform pg_advisory_xact_lock(hashtext('notice-address:' || p_stop_key));
  delete from release_notice_emails where id in (select id from release_notice_emails where sent_at < now() - interval '2 days' for update skip locked limit 100);
  if not exists (select 1 from release_list_recipients where list_id = rel.list_id and exact_hash = p_exact_hash and status = 'active' and invited_mail_at is not null) then return 'gone'; end if;
  if exists (select 1 from release_notices where release_id = p_release and exact_hash = p_exact_hash and state = 'sent') then return 'done'; end if;
  select count(distinct x.exact_hash) into live from release_list_recipients x join release_lists l on l.id = x.list_id where l.owner_id = p_owner and x.status in ('pending', 'active');
  budget := p_floor + p_per_recipient * live;
  if exists (select 1 from invitation_stops where address_key = p_stop_key)
     or (select count(*) from release_notice_emails where owner_id = p_owner and sent_at > now() - interval '24 hours') >= budget
     or (select count(*) from release_notice_emails where mailbox_hash = p_mailbox_hash and sent_at > now() - interval '24 hours') >= p_per_address then
    insert into release_notices (workspace_id, release_id, exact_hash, state) values (rel.workspace_id, p_release, p_exact_hash, 'held')
      on conflict (release_id, exact_hash) do update set state = 'held', updated_at = now() where release_notices.state <> 'sent';
    return 'held';
  end if;
  insert into release_notice_emails (workspace_id, owner_id, mailbox_hash) values (rel.workspace_id, p_owner, p_mailbox_hash);
  insert into release_notices (workspace_id, release_id, exact_hash, state) values (rel.workspace_id, p_release, p_exact_hash, 'sent')
    on conflict (release_id, exact_hash) do update set state = 'sent', updated_at = now() where release_notices.state <> 'sent';
  return 'ok';
end $$;
revoke execute on function claim_release_notice(uuid, text, text, text, text, int, int, int) from public, anon, authenticated;
grant execute on function claim_release_notice(uuid, text, text, text, text, int, int, int) to service_role;
