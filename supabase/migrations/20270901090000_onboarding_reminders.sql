-- One list of Setup steps for every role, with reminders (GLOSSARY: Setup Guide, Setup Reminder). The guide gains a
-- step for connecting a chat app and one for an Owner's numbers, so a person may skip them like the others. The
-- reminders (a line and a toast in the app, two emails) keep one row for each person. Neither new table has a
-- workspace_id (a reminder is about a person, not a Workspace), so the demo's two lists do not take them; the functions
-- below refuse the demo and its people. Service role only: row level security stays on with no policies.

alter table setup_guide_people drop constraint if exists setup_guide_people_skipped_check;
alter table setup_guide_people add constraint setup_guide_people_skipped_check
  check (skipped <@ array['about', 'ways', 'chat']::text[]);

-- One row for each person who has been reminded or who said "Don't remind me". `off_at` stops every reminder, the
-- ones in the app and the emails. `shown` counts the times the app reminded them (at most three), `emails` the emails
-- sent or given up on (at most two; two also means the steps were done by then).
create table onboarding_reminders (
  person_id text primary key references profiles(id) on delete cascade,
  off_at timestamptz,
  shown int not null default 0 check (shown between 0 and 3),
  last_shown_at timestamptz,
  emails int not null default 0 check (emails between 0 and 2),
  last_email_at timestamptz
);
alter table onboarding_reminders enable row level security;
revoke all on table onboarding_reminders from public, anon, authenticated;

-- Since when reminders exist: nobody who signed up before gets one. The row is made once, here.
create table onboarding_reminders_since (
  one boolean primary key default true check (one),
  since timestamptz not null
);
alter table onboarding_reminders_since enable row level security;
revoke all on table onboarding_reminders_since from public, anon, authenticated;
insert into onboarding_reminders_since (one, since) values (true, now());

-- Erasing a person removes it (spec 0071).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('onboarding_reminders', 'person_id', 'erased', 'row');

-- When a person's sign-in was made, for the day counts; null for someone without one (a Contact, a made-up person).
create function onboarding_signed_up_at(p_person text) returns timestamptz
language sql stable security definer set search_path = public as $$
  select u.created_at from profiles p join auth.users u on u.id = p.auth_user_id
  where p.id = p_person and p.erased_at is null and p.made_up_in is null
$$;
revoke execute on function onboarding_signed_up_at(text) from public, anon, authenticated;
grant execute on function onboarding_signed_up_at(text) to service_role;

-- Who may be emailed now: signed up after reminders began, with a confirmed address, an Owner, Admin or Member (never a
-- Guest, a Contact or a made-up person) of a Workspace in use, who did not say stop, and whose next email is due: the
-- first from two days after the sign-in (not after seven), the second from seven days (not after fourteen). The
-- Workspace returned is the one where their role is highest, for working out whether their steps are done.
create function onboarding_mail_due(p_now timestamptz, p_demo uuid, p_limit int, p_only text[] default null)
returns table (person_id text, email text, workspace_id uuid, role text, mail_number int)
language sql stable security definer set search_path = public as $$
  select * from (
    select distinct on (p.id) p.id, p.email::text, w.id, m.role::text,
      (case when coalesce(r.emails, 0) = 0 then 1 else 2 end)
    from auth.users u
    join profiles p on p.auth_user_id = u.id
    join memberships m on m.user_id = p.id and m.role in ('owner', 'admin', 'member')
    join workspaces w on w.id = m.workspace_id
    left join onboarding_reminders r on r.person_id = p.id
    where u.created_at >= (select since from onboarding_reminders_since where one)
      and u.email_confirmed_at is not null and p.email is not null
      and p.erased_at is null and p.made_up_in is null and r.off_at is null
      and w.id <> p_demo and w.practice_for is null and w.importing_at is null and w.closed_by_admin_at is null
      and w.closed_because is null and w.trial_closed_at is null and (w.trial_ends_at is null or w.trial_ends_at > p_now)
      and (p_only is null or p.id = any (p_only))
      and not exists (select 1 from account_deletions d where d.person_id = p.id and d.confirmed_at is not null)
      and (
        (coalesce(r.emails, 0) = 0 and p_now >= u.created_at + interval '2 days' and p_now < u.created_at + interval '7 days')
        or (r.emails = 1 and p_now >= u.created_at + interval '7 days' and p_now < u.created_at + interval '14 days')
      )
    order by p.id, case m.role when 'owner' then 0 when 'admin' then 1 else 2 end, m.created_at
  ) due
  order by 1
  limit p_limit
$$;
revoke execute on function onboarding_mail_due(timestamptz, uuid, int, text[]) from public, anon, authenticated;
grant execute on function onboarding_mail_due(timestamptz, uuid, int, text[]) to service_role;
