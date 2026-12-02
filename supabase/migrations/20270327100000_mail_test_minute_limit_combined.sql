-- Review findings on the mail tests (ticket 1783; spec 0083): the per-minute limit is "of either kind" for one Installation
-- Admin, so the count now takes both tests together (setting.test_email and setting.test_mailbox); the hour's limit stays
-- apart for each test. The function also pins pg_temp last in its search_path, as every security definer function here does.
-- Same arguments, same answers, same grants: only the service role may call it.
create or replace function claim_installation_mail_test(p_person text, p_actor_name text, p_kind text, p_subject text, p_per_minute int, p_per_hour int)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if p_kind not in ('setting.test_email', 'setting.test_mailbox') then raise exception 'unknown test'; end if;
  perform pg_advisory_xact_lock(hashtext('installation:mail-test:' || p_person));
  if (select count(*) from installation_audit_events where actor_id = p_person and kind in ('setting.test_email', 'setting.test_mailbox') and at > now() - interval '1 minute') >= p_per_minute then return 'minute'; end if;
  if (select count(*) from installation_audit_events where actor_id = p_person and kind = p_kind and at > now() - interval '1 hour') >= p_per_hour then return 'hour'; end if;
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    values (left(p_person, 64), coalesce(nullif(left(trim(p_actor_name), 120), ''), 'Someone'), p_kind, left(p_subject, 120));
  return null;
end $$;
revoke execute on function claim_installation_mail_test(text, text, text, text, int, int) from public, anon, authenticated;
grant execute on function claim_installation_mail_test(text, text, text, text, int, int) to service_role;
