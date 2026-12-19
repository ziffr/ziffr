-- Ask Ziffr's dialog, ticket 1 (spec 0128), review fixes. Adds only (replaces ask_dialog_push of 20270819090000; its type changes, so it is dropped first).
--   ask_dialog_push        now answers whether the turn was kept, and rechecks the Memory setting under a shared lock on the Workspace's key row,
--                          so a push racing a switch to Off cannot store text after Off.
--   ask_dialog_set_memory  sets Memory (and the acknowledgement, once) and, for Off, deletes every remembered turn of the Workspace, in one
--                          transaction under the row lock the push waits on: either both happen or neither.
drop function ask_dialog_push(uuid, uuid, text, text, text, timestamptz);
create function ask_dialog_push(p_id uuid, p_workspace uuid, p_person text, p_app text, p_words text, p_delete_after timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspace_model_keys k
    where k.workspace_id = p_workspace and k.enabled and k.ask_memory <> 'off' and k.ask_memory_ack_at is not null for share;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('ask_dialog:' || p_workspace::text || ':' || p_person || ':' || p_app, 0));
  insert into ask_dialog_turns (id, workspace_id, person_id, app, words, delete_after) values (p_id, p_workspace, p_person, p_app, p_words, p_delete_after);
  delete from ask_dialog_turns where id in (
    select id from ask_dialog_turns where workspace_id = p_workspace and person_id = p_person and app = p_app
    order by created_at desc, id desc offset 10);
  return true;
end $$;
revoke all on function ask_dialog_push(uuid, uuid, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function ask_dialog_push(uuid, uuid, text, text, text, timestamptz) to service_role;

-- Answers false when the Workspace has no key.
create function ask_dialog_set_memory(p_workspace uuid, p_memory text, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_memory not in ('off', '1h', '24h', '7d') then raise exception 'Not a Memory choice'; end if;
  update workspace_model_keys set ask_memory = p_memory,
    ask_memory_ack_at = coalesce(ask_memory_ack_at, now()),
    ask_memory_ack_by = case when ask_memory_ack_at is null then p_person else ask_memory_ack_by end
    where workspace_id = p_workspace;
  if not found then return false; end if;
  if p_memory = 'off' then delete from ask_dialog_turns where workspace_id = p_workspace; end if;
  return true;
end $$;
revoke all on function ask_dialog_set_memory(uuid, text, text) from public, anon, authenticated;
grant execute on function ask_dialog_set_memory(uuid, text, text) to service_role;
