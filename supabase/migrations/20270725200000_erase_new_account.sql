-- Ticket #2938: an invitation opened by another address may undo the account that this very sign-in made (GLOSSARY:
-- Deleted person). Only a new and empty account: what "new and empty" means is decided here, fail closed, and asked
-- again in the same transaction that erases.

-- Whether this person's account was made by this session and nothing is tied to it.
create function new_empty_account(p_person text, p_session uuid, p_address text, p_mailbox text, p_server_admins text[])
returns boolean language plpgsql security definer set search_path = public as $$
declare
  me profiles%rowtype;
  made timestamptz;
  began timestamptz;
  ref record;
  held boolean;
  address text := lower(p_address);
begin
  select * into me from profiles where id = p_person;
  if not found or me.auth_user_id is null or me.erased_at is not null or me.contact_workspace is not null
     or me.made_up_in is not null or coalesce(me.is_owner, false) or address is null
     or address is distinct from lower(me.email) or address = any (coalesce(p_server_admins, '{}')) then
    return false;
  end if;

  -- Made by this sign-in: the address was proven just now, by the sign-in that opened this session, and by no other.
  select email_confirmed_at into made from auth.users where id = me.auth_user_id;
  select created_at into began from auth.sessions where id = p_session and user_id = me.auth_user_id;
  if made is null or began is null or made < now() - interval '1 hour' or began > made + interval '10 minutes'
     or exists (select 1 from auth.sessions where user_id = me.auth_user_id and created_at < began) then
    return false;
  end if;

  -- Every column the database knows to refer to a person, so a table added later counts without being named here.
  -- Left out: the two notes Ziffr itself writes about a new sign-in (its welcome mail and a Tip).
  for ref in
    select r.table_name, r.column_name from person_references r
    where r.treatment <> 'not_a_person' and r.erasing is distinct from 'statement'
      and r.table_name not in ('welcome_mails', 'tips_sent')
  loop
    execute format('select exists (select 1 from public.%I where %I::text = $1)', ref.table_name, ref.column_name)
      into held using p_person;
    if held then return false; end if;
  end loop;

  -- What erase_person removes by address or mailbox, and somebody else (or the mailbox's own no) put there: any of it
  -- keeps the account, in whatever state it is. Each line matches a delete there the way that delete matches, so a
  -- delete added there needs a line here. trial_spent is what this address already had. Left out: sign_in_requests,
  -- this very sign-in's own rows.
  return not (
    exists (select 1 from invitations i where lower(i.email) = address or i.address_key = p_mailbox)
    or exists (select 1 from invitation_stops s where s.address_key = p_mailbox)
    or exists (select 1 from organisation_requests r, unnest(r.emails) e where lower(e) = address)
    or exists (select 1 from share_proposals s where lower(s.recipient_email) = address or s.recipient_key = p_mailbox)
    or exists (select 1 from release_list_recipients l
               where l.address_hash = encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex'))
    or exists (select 1 from deck_mails d where lower(d.recipient_email) = address or d.recipient_key = p_mailbox)
    or exists (select 1 from deck_mail_approvals a where a.address = lower(p_address) or a.address_key = p_mailbox)
    or exists (select 1 from practice_ways w where w.address_key = p_mailbox or lower(w.destination) = address)
    or exists (select 1 from held_replies h where h.address_hash = encode(sha256(convert_to(address, 'UTF8')), 'hex'))
    or exists (select 1 from trial_spent t where t.address_hash = encode(sha256(convert_to(p_mailbox, 'UTF8')), 'hex'))
  );
end $$;

-- erase_person, but only for a new and empty account. The row lock makes anything that would tie something to the
-- person wait, so what was asked still holds when the erasing happens. Intake rows that only came from this mailbox are
-- another Workspace's record, written before the account existed, so their sender stays.
create function erase_new_account(p_person text, p_session uuid, p_address text, p_mailbox text, p_sign_in_key text,
  p_server_admins text[], p_found jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform 1 from profiles where id = p_person for update;
  if not new_empty_account(p_person, p_session, p_address, p_mailbox, p_server_admins) then
    return jsonb_build_object('outcome', 'not_new');
  end if;
  return erase_person(p_person, p_address, p_mailbox, p_sign_in_key, p_server_admins, p_found - 'intake');
end $$;

revoke all on function new_empty_account(text, uuid, text, text, text[]) from public, anon, authenticated;
revoke all on function erase_new_account(text, uuid, text, text, text, text[], jsonb) from public, anon, authenticated;
grant execute on function new_empty_account(text, uuid, text, text, text[]) to service_role;
grant execute on function erase_new_account(text, uuid, text, text, text, text[], jsonb) to service_role;
