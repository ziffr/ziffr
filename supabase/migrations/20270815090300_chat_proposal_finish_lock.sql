-- Ask Ziffr writes 3, review fixes. (1) A proposal that may have written something never gives its reservation back, whatever the end asked for.
-- (2) Ending a proposal and a takeover of its run meet in one lock, so a takeover cannot slip between "the owner is me" and "the proposal ends".
-- (3) The in-flight marker is only set while the proposal is still running.
create or replace function chat_proposal_finish(p_id uuid, p_workspace uuid, p_person text, p_to text, p_result jsonb, p_owner uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  r chat_proposal_progress%rowtype;
  v_wrote boolean;
begin
  if p_to not in ('confirmed', 'refused', 'failed') then raise exception 'Not an end of a Chat Proposal.'; end if;
  perform pg_advisory_xact_lock(hashtext('ziffr-chat-proposal-run:' || p_id::text));
  perform 1 from chat_proposals where id = p_id and workspace_id = p_workspace and person_id = p_person and state = 'running' for update;
  if not found then return false; end if;
  select * into r from chat_proposal_progress where proposal_id = p_id and owner = p_owner;
  if not found then return false; end if;
  -- Something recorded, sent for approval, taken back, or of unknown result (also the item being written now): the reservation stays counted.
  v_wrote := r.writing is not null or jsonb_path_exists(r.progress,
    '$[*] ? (@.status == "recorded" || @.status == "awaiting_approval" || @.status == "undone" || @.status == "unknown" || (@.status == "refused" && (@.code == "failed" || @.code == "locked")))');
  if p_to = 'refused' and not v_wrote then perform chat_proposal_give_back(p_id); end if;
  update chat_proposals set state = p_to, decided_at = now(), result = p_result where id = p_id;
  return true;
end $$;

create or replace function chat_proposal_progress_alive(p_id uuid, p_owner uuid, p_index integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  hit integer;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-chat-proposal-run:' || p_id::text));
  perform 1 from chat_proposals where id = p_id and state = 'running';
  if not found then return false; end if;
  update chat_proposal_progress set writing = p_index, progress_at = now()
   where proposal_id = p_id and owner = p_owner and jsonb_array_length(progress) = p_index;
  get diagnostics hit = row_count;
  return hit = 1;
end $$;
