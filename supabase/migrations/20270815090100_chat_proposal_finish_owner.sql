-- A proposal's end now needs the run that holds it (Ask Ziffr writes 3): a retried press that finds a live run must not end the proposal or
-- give back its reservation. The owner is the one chat_proposal_progress_start gave; a finish by anyone else changes nothing and answers false.
drop function chat_proposal_finish(uuid, uuid, text, text, jsonb);
create function chat_proposal_finish(p_id uuid, p_workspace uuid, p_person text, p_to text, p_result jsonb, p_owner uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_to not in ('confirmed', 'refused', 'failed') then raise exception 'Not an end of a Chat Proposal.'; end if;
  perform 1 from chat_proposals where id = p_id and workspace_id = p_workspace and person_id = p_person and state = 'running' for update;
  if not found then return false; end if;
  perform 1 from chat_proposal_progress where proposal_id = p_id and owner = p_owner;
  if not found then return false; end if;
  if p_to = 'refused' then perform chat_proposal_give_back(p_id); end if;
  update chat_proposals set state = p_to, decided_at = now(), result = p_result where id = p_id;
  return true;
end $$;
revoke all on function chat_proposal_finish(uuid, uuid, text, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function chat_proposal_finish(uuid, uuid, text, text, jsonb, uuid) to service_role;
