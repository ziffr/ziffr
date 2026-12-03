-- The counts behind "Needs you" on the Installation Overview (spec 0084, B13): account facts only, numbers and nothing
-- else. Trials ending within 7 days and people who signed up over a day ago and never signed in come from the same
-- rules as the Workspaces and Users lists (the demo and Practice Workspaces and anonymous accounts are left out);
-- deletions waiting are confirmed with a run time ahead; failed runs are those the job refused.
create or replace function installation_needs() returns table (trials_ending int, never_signed_in int, deletions_waiting int, deletions_failed int)
language sql stable security definer set search_path = public as $$
  select
    (select count(*)::int from workspaces w where w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and w.practice_for is null
       and w.trial_ends_at is not null and w.trial_ends_at > now() and w.trial_ends_at <= now() + interval '7 days' and w.trial_closed_at is null),
    (select count(*)::int from auth.users u where u.deleted_at is null and not coalesce(u.is_anonymous, false)
       and u.last_sign_in_at is null and u.created_at < now() - interval '1 day' and not coalesce(u.banned_until > now(), false)),
    (select count(*)::int from account_deletions d where d.confirmed_at is not null and d.run_at > now() and d.refused is null),
    (select count(*)::int from account_deletions d where d.refused is not null)
$$;
revoke execute on function installation_needs() from public, anon, authenticated;
grant execute on function installation_needs() to service_role;
