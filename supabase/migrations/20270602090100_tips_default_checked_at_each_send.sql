-- The default for people who try Ziffr (spec 0091; GLOSSARY: Tip) is checked at every send, not only when it is recorded.
-- tip_default_due now answers who the default holds for now, whether or not it was recorded, with their address: the stop
-- of invitations is kept by mailbox, and only mailboxKey in the core spells a mailbox (international domains included), so
-- the core compares it and records the default itself.
drop function start_default_tips(uuid, timestamptz, text[]);
drop function tip_default_due(uuid, text[]);

-- A person with a sign-in who is an Owner, Admin or Member of a running Trial Workspace, or of a Workspace of a paying
-- Organisation: a trial that ended without a purchase counts no more. Never one who stopped Ziffr's emails for requests or
-- the Usage Digest, one whose account waits to be deleted, or the demo. p_unchosen leaves out everyone with a choice.
create function tip_default_due(p_demo uuid, p_only text[], p_unchosen boolean) returns table (person_id text, email text)
language sql stable security definer set search_path = public as $$
  select p.id, p.email::text
  from profiles p
  where p.auth_user_id is not null and p.email is not null and p.erased_at is null and p.made_up_in is null
    and (p_only is null or p.id = any (p_only))
    and exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id
      where m.user_id = p.id and m.role in ('owner', 'admin', 'member') and w.id <> p_demo and w.practice_for is null
        and w.importing_at is null and w.closed_by_admin_at is null and w.closed_because is null and w.trial_closed_at is null
        and (w.trial_ends_at > now() or (w.trial_ends_at is null and organisation_is_paying(w.organisation_id))))
    and not (p_unchosen and exists (select 1 from tip_choices c where c.person_id = p.id))
    and not exists (select 1 from email_opt_outs o where o.person_id = p.id)
    and not exists (select 1 from usage_digest_opt_outs u where u.person_id = p.id)
    and not exists (select 1 from account_deletions d where d.person_id = p.id and d.confirmed_at is not null)
  order by p.id
$$;
revoke execute on function tip_default_due(uuid, text[], boolean) from public, anon, authenticated;
grant execute on function tip_default_due(uuid, text[], boolean) to service_role;
