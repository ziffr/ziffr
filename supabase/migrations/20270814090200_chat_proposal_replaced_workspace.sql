-- Chat Proposals: one open proposal per person spans Workspaces, so the ones a new proposal replaces are named with their own Workspace, for
-- the Audit Log line of the right Workspace (spec 0123, ticket 2). Replaces the function of the table's migration; adds only.
create or replace function chat_proposal_open(p_id uuid, p_workspace uuid, p_person text, p_message text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_replaced jsonb := '[]'::jsonb;
  v_ws uuid;
  v_old uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('chatprop:' || p_person, 0));
  perform 1 from chat_proposals where id = p_id and workspace_id = p_workspace and person_id = p_person and state = 'preparing' for update;
  if not found then return null; end if;
  for v_old, v_ws in select id, workspace_id from chat_proposals where person_id = p_person and state = 'open' and id <> p_id for update loop
    perform chat_proposal_give_back(v_old);
    update chat_proposals set state = 'replaced', decided_at = now() where id = v_old;
    v_replaced := v_replaced || jsonb_build_object('id', v_old, 'workspace_id', v_ws);
  end loop;
  update chat_proposals set state = 'open', message_id = p_message, expires_at = now() + interval '10 minutes' where id = p_id;
  return jsonb_build_object('replaced', v_replaced);
end $$;
