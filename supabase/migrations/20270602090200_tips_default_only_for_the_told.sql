-- The default for people who try Ziffr (spec 0091; GLOSSARY: Tip): only a running trial starts one, only for who joined
-- since the Installation first had it on, and a "no" outlives the erasing of an account. Service role only.

-- The first time this Installation was seen with the default on: one row, written once and never changed. Whoever joined
-- before it was never told that Tips come by email.
create table tip_default_since (
  one boolean primary key default true check (one),
  since timestamptz not null default now()
);
alter table tip_default_since enable row level security;
revoke all on table tip_default_since from public, anon, authenticated;

-- What is left of an erased person who wanted no Tips or stopped Ziffr's emails: the hash of their mailbox (mailboxKey,
-- as the other kept marks are hashed) and nothing else. Only the default reads it; their own yes is not held back by it.
create table tip_stops (
  address_hash text primary key check (address_hash ~ '^[0-9a-f]{64}$')
);
alter table tip_stops enable row level security;
revoke all on table tip_stops from public, anon, authenticated;
insert into person_references (table_name, column_name, treatment, erasing) values ('tip_stops', 'address_hash', 'kept', null);

drop function tip_default_due(uuid, text[], boolean);

-- Who the default is for: a person with a sign-in who is an Owner, Admin or Member there. p_new: to start one, so only a
-- running Trial Workspace they joined since tip_default_since, and nobody with a choice. Otherwise: whether a recorded one
-- goes on, which a paying Organisation's Workspace also does. Never one who stopped Ziffr's emails for requests or the
-- Usage Digest, one whose account waits to be deleted, or the demo.
create function tip_default_due(p_demo uuid, p_only text[], p_new boolean) returns table (person_id text, email text)
language sql stable security definer set search_path = public as $$
  select p.id, p.email::text
  from profiles p
  where p.auth_user_id is not null and p.email is not null and p.erased_at is null and p.made_up_in is null
    and (p_only is null or p.id = any (p_only))
    and exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id
      where m.user_id = p.id and m.role in ('owner', 'admin', 'member') and w.id <> p_demo and w.practice_for is null
        and w.importing_at is null and w.closed_by_admin_at is null and w.closed_because is null and w.trial_closed_at is null
        and case when p_new then w.trial_ends_at > now() and exists (select 1 from tip_default_since s where m.created_at >= s.since)
          else w.trial_ends_at > now() or (w.trial_ends_at is null and organisation_is_paying(w.organisation_id)) end)
    and not (p_new and exists (select 1 from tip_choices c where c.person_id = p.id))
    and not exists (select 1 from email_opt_outs o where o.person_id = p.id)
    and not exists (select 1 from usage_digest_opt_outs u where u.person_id = p.id)
    and not exists (select 1 from account_deletions d where d.person_id = p.id and d.confirmed_at is not null)
  order by p.id
$$;
revoke execute on function tip_default_due(uuid, text[], boolean) from public, anon, authenticated;
grant execute on function tip_default_due(uuid, text[], boolean) to service_role;

-- erase_person as it was, with the kept Tips stop added.
create or replace function erase_person(p_person text, p_address text, p_mailbox text, p_sign_in_key text, p_server_admins text[], p_found jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare who profiles%rowtype; address text; is_admin boolean;
begin
  perform pg_advisory_xact_lock(hashtext('installation:claim'));
  select * into who from profiles where id = p_person for update;
  if not found then return jsonb_build_object('outcome', 'none'); end if;
  -- A Contact belongs to the Workspace that made them. Somebody who signed in on a Contact's row is a person of their own.
  if who.made_up_in is not null
     or (who.erased_at is null and who.auth_user_id is null and (who.contact_workspace is not null or who.role = 'Contact'))
     or exists (select 1 from feeds where person_id = p_person)
     or exists (select 1 from memberships where user_id = p_person and workspace_id = 'd3e00000-0000-4000-8000-000000000001') then
    return jsonb_build_object('outcome', 'not_a_person');
  end if;
  if exists (select 1 from memberships where user_id = p_person) then return jsonb_build_object('outcome', 'member'); end if;
  address := lower(who.email);
  if address is distinct from lower(p_address) then return jsonb_build_object('outcome', 'changed'); end if;
  is_admin := exists (select 1 from installation_admins where person_id = p_person)
    or (who.auth_user_id is not null and coalesce(address = any (p_server_admins), false));
  if is_admin
     and not exists (select 1 from installation_admins where person_id <> p_person)
     and not exists (select 1 from unnest(p_server_admins) a where a is distinct from address)
     and exists (select 1 from profiles where id <> p_person and auth_user_id is not null and made_up_in is null) then
    return jsonb_build_object('outcome', 'only_admin');
  end if;

  perform erase_person_from_versions(p_person, p_found -> 'names');
  if address is not null then
    update intake_log i set sender = x.sender from jsonb_to_recordset(coalesce(p_found -> 'intake', '[]')) x(id bigint, sender text)
      where i.id = x.id and i.sender_id is null;
    -- Also an Invitation sent to another spelling of the same mailbox.
    delete from invitations where lower(email) = address or address_key = p_mailbox;
    delete from share_proposals where lower(recipient_email) = address or recipient_key = p_mailbox;
    -- A no to Tips, or a stop of Ziffr's emails, outlives the account as a hash of the mailbox (spec 0091). Asked before
    -- the rows that say so are removed.
    insert into tip_stops (address_hash)
      select encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex')
      where p_mailbox is not null and (exists (select 1 from tip_choices where person_id = p_person and not wants)
        or exists (select 1 from email_opt_outs where person_id = p_person)
        or exists (select 1 from usage_digest_opt_outs where person_id = p_person)
        or exists (select 1 from invitation_stops where address_key = p_mailbox))
      on conflict do nothing;
    delete from invitation_stops where address_key = p_mailbox;
    delete from practice_ways where address_key = p_mailbox or lower(destination) = address;
    update email_sends set address_key = 'deleted-person' where address_key = p_mailbox;
    update invitation_emails set address_key = 'deleted-person' where address_key = p_mailbox;
    update trial_spent set address_hash = null where address_hash = encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex');
    delete from held_replies where address_hash = encode(sha256(convert_to(address, 'UTF8')), 'hex');
    delete from sign_in_requests where address_key = p_sign_in_key;
    -- A Release List's Recipient at this address (spec 0081); the address itself is sealed, the mailbox is not.
    delete from release_list_recipients where address_hash = encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex');
  end if;
  perform erase_person_rows(p_person);
  update profiles set name = 'Deleted person', email = null, phone = null, slack_handle = null, role = '', color = '#8a8f98',
    appearance = 'system', is_owner = false, erased_at = coalesce(erased_at, now())
    where id = p_person;
  return jsonb_build_object('outcome', 'ok', 'auth_user_id', who.auth_user_id);
end $$;
