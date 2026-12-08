-- Release Lists in a Trial Workspace (GLOSSARY: Trial Workspace, Trial Limit, Release List, Recipient). A trial has the
-- feature with few Recipients, and its Release mail counts against the trial's daily limits like everything else it sends.

-- Takes the room for one mail of a Release List right before it is sent: true outside a trial; false for an ended trial or
-- when a daily limit is reached. An invitation of a Recipient counts as a message and as an invitation email (the trial's
-- and all trials' daily numbers). The count is kept in trial_spent, so deleting the Workspace gives nothing back.
create function claim_trial_release_mail(p_workspace uuid, p_invitation boolean, p_per_day int)
returns boolean language plpgsql security definer set search_path = public as $$
declare ends timestamptz; t uuid; lim trial_limits;
begin
  select trial_ends_at, coalesce(trial_group, id) into ends, t from workspaces where id = p_workspace;
  if not found then return false; end if;
  if ends is null then return true; end if;
  if ends <= now() then return false; end if;
  if p_per_day is null or p_per_day < 1 then raise exception 'trial limit out of range'; end if;
  perform pg_advisory_xact_lock(hashtext('invitation-workspace:' || p_workspace::text));
  perform pg_advisory_xact_lock(hashtext('trial-sends:' || p_workspace::text));
  delete from trial_spent where id in (select id from trial_spent where spent_at < now() - interval '48 hours' for update skip locked limit 100);
  if (select count(*) from trial_sends where workspace_id = p_workspace and sent_at > now() - interval '24 hours')
     + trial_spent_since(p_workspace, 'message', now() - interval '24 hours') >= p_per_day then
    return false;
  end if;
  if p_invitation then
    -- One lock for all trials, always taken last (as claim_invitation_email does).
    perform pg_advisory_xact_lock(hashtext('invitation-trials'));
    lim := trial_limit_numbers();
    if (select count(*) from invitation_emails where workspace_id = p_workspace and sent_at > now() - interval '24 hours')
       + trial_spent_since(p_workspace, 'invitation', now() - interval '24 hours') >= lim.invitations_per_day then
      return false;
    end if;
    if (select count(*) from invitation_emails where in_trial and sent_at > now() - interval '24 hours')
       + (select count(*) from trial_spent where kind = 'invitation' and spent_at > now() - interval '24 hours') >= lim.invitations_all_per_day then
      return false;
    end if;
    insert into trial_spent (trial, kind, spent_at) values (t, 'invitation', now());
  end if;
  insert into trial_spent (trial, kind, spent_at) values (t, 'message', now());
  return true;
end $$;
revoke execute on function claim_trial_release_mail(uuid, boolean, int) from public, anon, authenticated;
grant execute on function claim_trial_release_mail(uuid, boolean, int) to service_role;

-- claim_recipient_invitation as it was (20270405100000), with the cap counted per trial in a Trial Workspace.
create or replace function claim_recipient_invitation(p_row jsonb, p_owner text, p_mailbox_hash text, p_stop_key text, p_may_mail boolean, p_cap int, p_per_hour int, p_per_workspace int, p_per_address int)
returns text language plpgsql security definer set search_path = public as $$
declare r release_list_recipients; t uuid;
begin
  if p_owner is null or p_mailbox_hash is null or p_stop_key is null then return 'hourly'; end if;
  r := jsonb_populate_record(null::release_list_recipients, p_row);
  perform pg_advisory_xact_lock(hashtext('recipient-owner:' || p_owner));
  perform pg_advisory_xact_lock(hashtext('invitation-address:' || p_stop_key));
  perform pg_advisory_xact_lock(hashtext('invitation-workspace:' || r.workspace_id::text));
  delete from recipient_invitation_emails where id in (select id from recipient_invitation_emails where sent_at < now() - interval '2 days' for update skip locked limit 100);
  if exists (select 1 from release_list_recipients where list_id = r.list_id and exact_hash = r.exact_hash and status in ('pending', 'active')) then return 'duplicate'; end if;
  if (select count(*) from recipient_invitation_emails where sent_by = p_owner and sent_at > now() - interval '1 hour') >= p_per_hour then return 'hourly'; end if;
  -- In a Trial Workspace the cap is for the whole trial (every Owner and every Workspace of it), not per Owner.
  select coalesce(trial_group, id) into t from workspaces where id = r.workspace_id and trial_ends_at is not null;
  if t is not null then perform pg_advisory_xact_lock(hashtext('trial-recipients:' || t::text)); end if;
  if p_cap is not null
     and not exists (select 1 from release_list_recipients x join release_lists l on l.id = x.list_id join workspaces w on w.id = x.workspace_id
       where case when t is null then l.owner_id = p_owner else coalesce(w.trial_group, w.id) = t end and x.exact_hash = r.exact_hash and x.status in ('pending', 'active'))
     and (select count(distinct x.exact_hash) from release_list_recipients x join release_lists l on l.id = x.list_id join workspaces w on w.id = x.workspace_id
       where case when t is null then l.owner_id = p_owner else coalesce(w.trial_group, w.id) = t end and x.status in ('pending', 'active')) >= p_cap then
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


-- The new Trial Limit's name, so Ziffr Cloud and the Installation settings page may set it. The core reads the number;
-- no database check does, so the trial_limits row has no column for it.
create or replace function trial_limit_names() returns text
language sql immutable as $$ select '^ZIFFR_TRIAL_(DAYS|GRACE_DAYS|MAX|LIMIT_(PEOPLE|INVITATIONS_PER_DAY|INVITATIONS_ALL_PER_DAY|METRICS|MESSAGES_PER_DAY|KEYS|FEEDS|ASSISTANTS|WEBHOOKS|WEBHOOK_SENDS_PER_DAY|VIEW_LINKS|RELEASE_RECIPIENTS))$' $$;
