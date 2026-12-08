-- Tips on by default for people who try Ziffr (spec 0091; GLOSSARY: Tip), where ZIFFR_TIPS_DEFAULT_FOR_TRIALS says so.
-- A choice Ziffr made is recorded as such ('trial_default'), never as a yes the person gave.
alter table tip_choices drop constraint tip_choices_chosen_where_check;
alter table tip_choices add constraint tip_choices_chosen_where_check check (chosen_where in ('home', 'settings', 'stop_link', 'trial_default'));

-- Who the default is for and has no choice yet: a person with a sign-in who is an Owner, Admin or Member of a running
-- Trial Workspace. Never anyone with a choice of their own (a no or a stop link stays), one who stopped Ziffr's emails
-- (requests, the Usage Digest or invitations), one whose account waits to be deleted, or the demo. The invitation stop is
-- kept by mailbox, spelled here as mailboxKey does: no "+tag", and for Gmail no dots.
create function tip_default_due(p_demo uuid, p_only text[] default null) returns setof text
language sql stable security definer set search_path = public as $$
  select p.id
  from profiles p
  cross join lateral (select split_part(lower(trim(p.email::text)), '@', 1) as local, rtrim(split_part(lower(trim(p.email::text)), '@', 2), '.') as domain) a
  where p.auth_user_id is not null and p.email is not null and p.erased_at is null and p.made_up_in is null
    and (p_only is null or p.id = any (p_only))
    and exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id
      where m.user_id = p.id and m.role in ('owner', 'admin', 'member') and w.id <> p_demo and w.practice_for is null
        and w.importing_at is null and w.closed_by_admin_at is null and w.closed_because is null and w.trial_closed_at is null
        and w.trial_ends_at > now())
    and not exists (select 1 from tip_choices c where c.person_id = p.id)
    and not exists (select 1 from email_opt_outs o where o.person_id = p.id)
    and not exists (select 1 from usage_digest_opt_outs u where u.person_id = p.id)
    and not exists (select 1 from invitation_stops s where s.address_key = case when a.domain in ('gmail.com', 'googlemail.com')
      then replace(split_part(a.local, '+', 1), '.', '') || '@gmail.com' else split_part(a.local, '+', 1) || '@' || a.domain end)
    and not exists (select 1 from account_deletions d where d.person_id = p.id and d.confirmed_at is not null)
$$;
revoke execute on function tip_default_due(uuid, text[]) from public, anon, authenticated;
grant execute on function tip_default_due(uuid, text[]) to service_role;

-- Records the default for those who are due, so that the scheduled job's rhythm starts. A choice that is already there,
-- also one made at the same moment, is never touched.
create function start_default_tips(p_demo uuid, p_now timestamptz, p_only text[] default null) returns void
language sql security definer set search_path = public as $$
  insert into tip_choices (person_id, wants, chosen_at, chosen_where)
  select due, true, p_now, 'trial_default' from tip_default_due(p_demo, p_only) as due
  on conflict (person_id) do nothing
$$;
revoke execute on function start_default_tips(uuid, timestamptz, text[]) from public, anon, authenticated;
grant execute on function start_default_tips(uuid, timestamptz, text[]) to service_role;
