-- Connecting Slack wrote only slack_links since 20270709100000 copied the old ones once, so /workspace and /ziffr did not
-- know anyone who linked afterwards (spec 0112; GLOSSARY: Chat Connection). The core now keeps both; this repairs what
-- is already stored: a member's live link, on a Slack team their Organisation holds, takes the place of an older account
-- link of the same person or of the same Slack user. Adds only. ziffr.demo_seed as in 20270709100000; no demo row changes.
select set_config('ziffr.demo_seed', 'on', true);

create temporary table slack_account_links_live on commit drop as
select organisation_id, person_id, team_id, slack_user_id, matched_by, email, linked_at from (
  select distinct on (organisation_id, team_id, slack_user_id) * from (
    select distinct on (w.organisation_id, l.team_id, l.person_id) w.organisation_id, l.person_id, l.team_id, l.slack_user_id, l.matched_by, l.email, l.linked_at
    from slack_links l
    join workspaces w on w.id = l.workspace_id
    where exists (select 1 from slack_installations i where i.organisation_id = w.organisation_id and i.team_id = l.team_id and i.revoked_at is null)
      and exists (select 1 from memberships m where m.workspace_id = l.workspace_id and m.user_id = l.person_id)
      and (l.matched_by = 'code' or not slack_stopped(l.workspace_id, l.person_id))
      -- A match by address counts for nothing where the person already has an account link made with a code.
      and (l.matched_by = 'code' or not exists (select 1 from slack_account_links a
             where a.organisation_id = w.organisation_id and a.team_id = l.team_id and a.person_id = l.person_id and a.matched_by = 'code'))
    -- A code the person sent comes before a match by address, then the newest.
    order by w.organisation_id, l.team_id, l.person_id, (l.matched_by = 'code') desc, l.linked_at desc
  ) per_person
  order by organisation_id, team_id, slack_user_id, (matched_by = 'code') desc, linked_at desc
) folded;

-- Hosted: the disconnect link in the connection email ended the per-Workspace link only. Where the Audit Log says the
-- person used it after the account link was made and no link of theirs for that Slack user is left in the Organisation,
-- the account link goes. Other links without a row behind them stay: nothing says they were disconnected.
delete from slack_account_links a using organisations o
  where o.id = a.organisation_id and not o.implicit
    and not exists (select 1 from slack_links l join workspaces w on w.id = l.workspace_id
                    where w.organisation_id = a.organisation_id and l.person_id = a.person_id and l.team_id = a.team_id and l.slack_user_id = a.slack_user_id)
    and exists (select 1 from audit_events e join workspaces w on w.id = e.workspace_id
                where w.organisation_id = a.organisation_id and e.kind = 'slack.account_disconnected'
                  and e.object_type = 'person' and e.object_id = a.person_id and e.at > a.linked_at);

-- A live link made with a code replaces a stored match by address, whatever the dates. Otherwise the newer of the two
-- wins, over the person's own old one or another holder of that Slack user; a match by address never takes the place of
-- a link made with a code.
delete from slack_account_links a using slack_account_links_live l
  where a.organisation_id = l.organisation_id and a.team_id = l.team_id
    and ((l.matched_by = 'code' and a.matched_by = 'email')
      or (a.linked_at < l.linked_at and (l.matched_by = 'code' or a.matched_by = 'email')))
    and (a.person_id = l.person_id or a.slack_user_id = l.slack_user_id);

insert into slack_account_links (organisation_id, person_id, team_id, slack_user_id, matched_by, email, linked_at)
select organisation_id, person_id, team_id, slack_user_id, matched_by, email, linked_at from slack_account_links_live
on conflict do nothing;

-- A self-hosted Installation keeps its Workspaces apart: an account link with no link behind it was disconnected.
delete from slack_account_links a using organisations o
  where o.id = a.organisation_id and o.implicit
    and not exists (select 1 from slack_links l join workspaces w on w.id = l.workspace_id
                    where w.organisation_id = a.organisation_id and l.person_id = a.person_id and l.team_id = a.team_id);
