-- The disconnect link in a "Slack account connected" email ends that link in one transaction, also where /workspace and
-- /ziffr ask who the Slack user is (slack_account_links; spec 0112, GLOSSARY: Chat Connection). Only the link made at the
-- moment the email names, and only the same Slack user of the same team, as disconnect_my_slack does for the person's own.
create or replace function disconnect_slack_link(p_workspace uuid, p_person text, p_linked_at timestamptz) returns integer
language plpgsql as $$
declare v_team text; v_user text;
begin
  delete from slack_links where workspace_id = p_workspace and person_id = p_person and linked_at = p_linked_at
    returning team_id, slack_user_id into v_team, v_user;
  if not found then return 0; end if;
  delete from slack_account_links a using workspaces w
    where w.id = p_workspace and a.organisation_id = w.organisation_id and a.person_id = p_person and a.team_id = v_team and a.slack_user_id = v_user;
  delete from chat_current_workspaces where person_id = p_person and app = 'slack' and team_key = v_team;
  update chat_proposals set state = 'expired', decided_at = now()
    where workspace_id = p_workspace and person_id = p_person and app = 'slack' and state in ('preparing', 'open');
  delete from ask_dialog_turns where workspace_id = p_workspace and person_id = p_person and app = 'slack';
  return 1;
end $$;
revoke all on function disconnect_slack_link(uuid, text, timestamptz) from public, anon, authenticated;
