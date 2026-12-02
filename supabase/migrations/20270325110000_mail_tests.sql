-- The two mail tests on the Installation Settings page (spec 0083, ticket 3; GLOSSARY: Installation Settings, Mailbox):
-- Send a test email and Receive a test email. installation_mail_tests keeps, for each test, when it last worked and when
-- it last failed, with the failure in the fixed plain words the page shows (never a server's own words, a password or an
-- address), and for the receiving test the name of the mail server found in the test message, for the sender check.
-- claim_installation_mail_test counts and records an attempt in one locked step: at most p_per_minute a minute and
-- p_per_hour an hour for each Installation Admin and test, so the page cannot be used to send mail or knock on servers.
create table installation_mail_tests (
  test text primary key check (test in ('send', 'receive')),
  ok_at timestamptz,
  failed_at timestamptz,
  failure text check (char_length(failure) <= 300),
  server_name text check (char_length(server_name) <= 200)
);
alter table installation_mail_tests enable row level security;
revoke all on table installation_mail_tests from public, anon, authenticated;

-- Records an attempt and answers null, or 'minute' / 'hour' when the person is over that limit (nothing is recorded then).
create or replace function claim_installation_mail_test(p_person text, p_actor_name text, p_kind text, p_subject text, p_per_minute int, p_per_hour int)
returns text language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('setting.test_email', 'setting.test_mailbox') then raise exception 'unknown test'; end if;
  perform pg_advisory_xact_lock(hashtext('installation:mail-test:' || p_person));
  if (select count(*) from installation_audit_events where actor_id = p_person and kind = p_kind and at > now() - interval '1 minute') >= p_per_minute then return 'minute'; end if;
  if (select count(*) from installation_audit_events where actor_id = p_person and kind = p_kind and at > now() - interval '1 hour') >= p_per_hour then return 'hour'; end if;
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    values (left(p_person, 64), coalesce(nullif(left(trim(p_actor_name), 120), ''), 'Someone'), p_kind, left(p_subject, 120));
  return null;
end $$;
revoke execute on function claim_installation_mail_test(text, text, text, text, int, int) from public, anon, authenticated;
grant execute on function claim_installation_mail_test(text, text, text, text, int, int) to service_role;
