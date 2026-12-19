-- A takeover must never write an item twice (Ask Ziffr writes 3). `writing` marks the item a run is about to write; the run moves progress_at
-- (a heartbeat) before and after each item. A run that takes over finds the marked item with an unknown result: the item is kept as
-- "unknown" (the person is told to check in Ziffr) and is not written again.
alter table chat_proposal_progress add column writing integer;

create or replace function chat_proposal_progress_start(p_id uuid, p_workspace uuid, p_owner uuid, p_stale integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r chat_proposal_progress%rowtype;
  kept jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-chat-proposal-run:' || p_id::text));
  perform 1 from chat_proposals where id = p_id and workspace_id = p_workspace and state = 'running';
  if not found then return null; end if;
  select * into r from chat_proposal_progress where proposal_id = p_id;
  if not found then
    insert into chat_proposal_progress (proposal_id, workspace_id, owner) values (p_id, p_workspace, p_owner);
    return jsonb_build_object('progress', '[]'::jsonb, 'resumed', false);
  end if;
  if r.progress_at > now() - make_interval(secs => p_stale) then return null; end if;
  kept := r.progress;
  -- The item that was being written when the run went quiet: its result is not known, and it is never written again.
  if r.writing is not null and r.writing = jsonb_array_length(kept) then
    kept := kept || jsonb_build_array(jsonb_build_object('metric', '', 'status', 'unknown'));
  end if;
  update chat_proposal_progress set owner = p_owner, progress = kept, writing = null, progress_at = now() where proposal_id = p_id;
  return jsonb_build_object('progress', kept, 'resumed', true);
end $$;

create or replace function chat_proposal_progress_append(p_id uuid, p_owner uuid, p_index integer, p_item jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  hit integer;
begin
  update chat_proposal_progress
     set progress = progress || jsonb_build_array(p_item), progress_at = now(), writing = null
   where proposal_id = p_id and owner = p_owner and jsonb_array_length(progress) = p_index;
  get diagnostics hit = row_count;
  return hit = 1;
end $$;

drop function chat_proposal_progress_alive(uuid, uuid);
-- Asked before each item: still the owner, and item p_index is the next one. Marks it as being written and moves progress_at.
create function chat_proposal_progress_alive(p_id uuid, p_owner uuid, p_index integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  hit integer;
begin
  update chat_proposal_progress set writing = p_index, progress_at = now()
   where proposal_id = p_id and owner = p_owner and jsonb_array_length(progress) = p_index;
  get diagnostics hit = row_count;
  return hit = 1;
end $$;
revoke all on function chat_proposal_progress_alive(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function chat_proposal_progress_alive(uuid, uuid, integer) to service_role;
