-- Chat Proposals (spec 0123): a press that finds a proposal still "open" but NOT past its time (it landed between the claim and the commit
-- of `chat_proposal_open`) no longer ends it "expired": only a proposal whose time is up is ended. The press answers "running" (the words
-- "That is being done right now"), and the proposal stays open for the next tap. A proposal that is claimed and has no result yet answers
-- "running" to any other press too, not "done": the first run is still going. Nothing here touches demo rows.
create or replace function chat_proposal_why(p_id uuid, p_workspace uuid, p_person text, p_app text, p_conversation text, p_message text, p_event text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r chat_proposals%rowtype;
begin
  select * into r from chat_proposals where id = p_id and workspace_id = p_workspace and person_id = p_person and app = p_app
    and conversation_id = p_conversation and message_id = p_message for update;
  if not found then return jsonb_build_object('outcome', 'none'); end if;
  if r.state = 'open' then
    if r.expires_at > now() then return jsonb_build_object('outcome', 'running'); end if;
    perform chat_proposal_give_back(r.id);
    update chat_proposals set state = 'expired', decided_at = now() where id = r.id;
    return jsonb_build_object('outcome', 'expired', 'ended_now', true, 'kind', r.kind);
  end if;
  if r.state = 'expired' then return jsonb_build_object('outcome', 'expired'); end if;
  if r.state = 'replaced' then return jsonb_build_object('outcome', 'replaced'); end if;
  if r.state = 'running' and r.result is null and r.decided_event_id is not null and r.decided_event_id = p_event then
    return jsonb_build_object('outcome', 'resume', 'id', r.id, 'kind', r.kind, 'args', r.args, 'before', r."before", 'args_hash', r.args_hash);
  end if;
  if r.state = 'running' and r.result is null then return jsonb_build_object('outcome', 'running'); end if;
  if r.state in ('running', 'confirmed', 'declined', 'refused', 'failed') then return jsonb_build_object('outcome', 'done'); end if;
  return jsonb_build_object('outcome', 'none');
end $$;
revoke all on function chat_proposal_why(uuid, uuid, text, text, text, text, text) from public, anon, authenticated, service_role;
