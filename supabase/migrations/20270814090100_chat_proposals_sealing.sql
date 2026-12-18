-- Chat Proposals and the Workspace Key change (spec 0123, ticket 2): the immutability trigger lets the key job re-seal args and before to a
-- newer key version through seal_chat_proposal, and refuses every other writer. Adds only (replaces the function of the table's migration).
create or replace function chat_proposals_guard() returns trigger language plpgsql as $$
declare
  v_terminal text[] := array['confirmed', 'declined', 'expired', 'replaced', 'refused', 'not_shown', 'failed'];
begin
  -- The one exception, for the Workspace Key job: args and before may go from one key version to a newer one, by seal_chat_proposal
  -- below and nothing else (the mark it sets for its own statement, and its owner); every other column stays as it was, in any state, and
  -- the new values must be in the sealed format at a higher version, never plain, never sideways.
  if current_setting('ziffr.sealing_chat_proposal', true) = 'on'
     and current_user = (select pg_get_userbyid(proowner) from pg_proc where oid = 'seal_chat_proposal(uuid,uuid,text,text,text,text)'::regprocedure)
     and (to_jsonb(new) - 'args' - 'before') = (to_jsonb(old) - 'args' - 'before')
     and (new.args = old.args or (sealed_format(new.args) and sealed_format(old.args) and sealed_version(new.args) > sealed_version(old.args)))
     and (new."before" = old."before" or (sealed_format(new."before") and sealed_format(old."before") and sealed_version(new."before") > sealed_version(old."before"))) then
    return new;
  end if;
  if new.id <> old.id or new.workspace_id <> old.workspace_id or new.person_id <> old.person_id or new.app <> old.app
     or new.conversation_id <> old.conversation_id or new.source_message_id <> old.source_message_id or new.kind <> old.kind
     or new.args <> old.args or new."before" <> old."before" or new.args_hash <> old.args_hash
     or new.created_at <> old.created_at or new.provider <> old.provider or new.reserved_day <> old.reserved_day then
    raise exception 'A Chat Proposal says what it said when it was made.';
  end if;
  -- The 30 days may be shortened (a decided row is cleared sooner), never extended.
  if new.delete_after > old.delete_after then raise exception 'A Chat Proposal is not kept longer.'; end if;
  if new.reserved_values > old.reserved_values then raise exception 'A Chat Proposal cannot hold more than it reserved.'; end if;
  if old.state = any (v_terminal) then
    if (to_jsonb(new) - 'reserved_values' - 'delete_after') is distinct from (to_jsonb(old) - 'reserved_values' - 'delete_after') then raise exception 'A decided Chat Proposal does not change.'; end if;
    return new;
  end if;
  if old.message_id is not null and new.message_id is distinct from old.message_id then raise exception 'The message of a Chat Proposal is set once.'; end if;
  if old.message_id is null and new.message_id is not null and not (old.state = 'preparing' and new.state = 'open') then
    raise exception 'The message of a Chat Proposal is set when it is shown.';
  end if;
  -- It may be shortened (and is set again, to ten minutes from now, when it is shown); never made longer otherwise.
  if new.expires_at > old.expires_at and not (old.state = 'preparing' and new.state = 'open') then raise exception 'A Chat Proposal does not last longer.'; end if;
  if new.result is distinct from old.result and old.result is not null then raise exception 'The result of a Chat Proposal is set once.'; end if;
  if new.state <> old.state and not (
       (old.state = 'preparing' and new.state in ('open', 'not_shown', 'expired'))
    or (old.state = 'open' and new.state in ('running', 'declined', 'expired', 'replaced', 'refused'))
    or (old.state = 'running' and new.state in ('confirmed', 'refused', 'failed'))) then
    raise exception 'A Chat Proposal does not go from % to %.', old.state, new.state;
  end if;
  if new.state = 'open' and old.state = 'open' and new.message_id is distinct from old.message_id then raise exception 'The message of a Chat Proposal is set once.'; end if;
  return new;
end $$;

create function seal_chat_proposal(p_workspace uuid, p_id uuid, p_args_was text, p_args text, p_before_was text, p_before text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  if not coalesce(sealed_format(p_args), false) or not coalesce(sealed_format(p_before), false) then raise exception 'Not a sealed value'; end if;
  perform set_config('ziffr.sealing_chat_proposal', 'on', true);
  update chat_proposals set args = p_args, "before" = p_before
    where id = p_id and workspace_id = p_workspace and args = p_args_was and "before" = p_before_was;
  get diagnostics n = row_count;
  perform set_config('ziffr.sealing_chat_proposal', 'off', true);
  return n = 1;
end $$;
revoke all on function seal_chat_proposal(uuid, uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function seal_chat_proposal(uuid, uuid, text, text, text, text) to service_role;
