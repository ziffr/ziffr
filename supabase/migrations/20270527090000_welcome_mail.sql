-- The Welcome Email (ticket #2301; GLOSSARY: Welcome Email). Neither table has a workspace_id (it is about a person or
-- the Installation), so the demo's two lists do not take them; the function below refuses the demo and its people.
-- Service role only: row level security stays on with no policies.

-- One row for each person who was sent it, or was due and may not get it. The key refuses a second one.
create table welcome_mails (
  person_id text primary key references profiles(id) on delete cascade,
  claimed_at timestamptz not null default now()
);
alter table welcome_mails enable row level security;
revoke all on table welcome_mails from public, anon, authenticated;

-- Since when it has been switched on, so that nobody who had a sign-in before then gets one. No row while it is off.
create table welcome_mail_since (
  one boolean primary key default true check (one),
  since timestamptz not null
);
alter table welcome_mail_since enable row level security;
revoke all on table welcome_mail_since from public, anon, authenticated;

-- Erasing a person removes it (spec 0071).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('welcome_mails', 'person_id', 'erased', 'row');

-- Who is due: a sign-in made after p_after with a confirmed address, not yet recorded, who is an Owner, Admin or Member
-- of a Workspace that is in use. It goes only to the address Ziffr kept for them (profiles.email): some sign-in providers
-- mark an address confirmed that nobody proved. Security definer because only the sign-in records say when an account
-- was made. `owns` and `trial` say which of the fixed texts they get.
create function welcome_mail_due(p_after timestamptz, p_demo uuid, p_limit int, p_only text[] default null)
returns table (person_id text, email text, owns boolean, trial boolean)
language sql stable security definer set search_path = public as $$
  select p.id, p.email::text, bool_or(m.role = 'owner'), bool_or(m.role = 'owner' and w.trial_ends_at is not null)
  from auth.users u
  join profiles p on p.auth_user_id = u.id
  join memberships m on m.user_id = p.id and m.role in ('owner', 'admin', 'member')
  join workspaces w on w.id = m.workspace_id
  where u.created_at >= p_after and u.email_confirmed_at is not null and p.email is not null
    and p.erased_at is null and p.made_up_in is null
    and w.id <> p_demo and w.practice_for is null and w.importing_at is null and w.closed_by_admin_at is null
    and w.closed_because is null and w.trial_closed_at is null and (w.trial_ends_at is null or w.trial_ends_at > now())
    and (p_only is null or p.id = any (p_only))
    and not exists (select 1 from welcome_mails s where s.person_id = p.id)
    and not exists (select 1 from account_deletions d where d.person_id = p.id and d.confirmed_at is not null)
  group by p.id, p.email, u.created_at
  order by u.created_at, p.id
  limit p_limit
$$;
revoke execute on function welcome_mail_due(timestamptz, uuid, int, text[]) from public, anon, authenticated;
grant execute on function welcome_mail_due(timestamptz, uuid, int, text[]) to service_role;
