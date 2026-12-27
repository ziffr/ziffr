-- Writes the account link (slack_account_links: who /workspace and /ziffr take a Slack user for; spec 0112, GLOSSARY:
-- Chat Connection) for a link just kept in a Workspace, in one transaction, so a disconnect that runs at the same moment
-- is never undone. It locks the per-Workspace link first and then takes the stop lock, the order disconnect_my_slack
-- uses, and writes nothing when that link is gone. A code takes the Slack user from another holder and returns them; a
-- match by address takes nothing and never replaces the person's own code link (23505 and ZF001 are told to the core).
create or replace function keep_slack_account_link(p_workspace uuid, p_person text, p_team text, p_slack_user text, p_matched_by text, p_email text) returns text
language plpgsql as $$
declare v_org uuid; v_lost text;
begin
  perform 1 from slack_links where workspace_id = p_workspace and person_id = p_person and team_id = p_team and slack_user_id = p_slack_user for update;
  if not found then return null; end if;
  perform slack_stop_lock(p_workspace, p_person);
  select organisation_id into v_org from workspaces where id = p_workspace;
  -- A Contact has no account link, and only the Organisation that holds the Slack team keeps one.
  if v_org is null
     or not exists (select 1 from memberships where workspace_id = p_workspace and user_id = p_person)
     or not exists (select 1 from slack_installations where organisation_id = v_org and team_id = p_team and revoked_at is null) then
    return null;
  end if;
  if p_matched_by = 'email' and exists (select 1 from slack_account_links where organisation_id = v_org and team_id = p_team and person_id = p_person and matched_by = 'code') then
    return null;
  end if;
  if p_matched_by = 'code' then
    delete from slack_account_links where organisation_id = v_org and team_id = p_team and slack_user_id = p_slack_user and person_id <> p_person
      returning person_id into v_lost;
  end if;
  insert into slack_account_links (organisation_id, person_id, team_id, slack_user_id, matched_by, email, linked_at)
    values (v_org, p_person, p_team, p_slack_user, p_matched_by, p_email, now())
    on conflict (organisation_id, person_id, team_id) do update
      set slack_user_id = excluded.slack_user_id, matched_by = excluded.matched_by, email = excluded.email, linked_at = excluded.linked_at;
  return v_lost;
end $$;
revoke all on function keep_slack_account_link(uuid, text, text, text, text, text) from public, anon, authenticated;
