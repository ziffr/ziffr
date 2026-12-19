-- Ask Ziffr's dialog, ticket 1 (spec 0128): a push that races a shortened Memory time takes its expiry from the setting it locked, not from
-- the one the caller read earlier. Adds only (replaces ask_dialog_push of 20270819090200 with the same signature).
create or replace function ask_dialog_push(p_id uuid, p_workspace uuid, p_person text, p_app text, p_words text, p_delete_after timestamptz, p_started timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  setting text;
begin
  select k.ask_memory into setting from workspace_model_keys k
    where k.workspace_id = p_workspace and k.enabled and k.ask_memory <> 'off' and k.ask_memory_ack_at is not null for share;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('ask_dialog:' || p_workspace::text || ':' || p_person, 0));
  if p_started is null then return false; end if;
  if exists (select 1 from ask_dialog_forgotten f where f.workspace_id = p_workspace and f.person_id = p_person and f.app = p_app and f.forgotten_at > p_started) then return false; end if;
  delete from ask_dialog_turns where workspace_id = p_workspace and person_id = p_person and delete_after < now();
  insert into ask_dialog_turns (id, workspace_id, person_id, app, words, delete_after) values (p_id, p_workspace, p_person, p_app, p_words,
    least(p_delete_after, now() + case setting when '1h' then interval '1 hour' when '24h' then interval '24 hours' else interval '7 days' end));
  delete from ask_dialog_turns where id in (
    select id from ask_dialog_turns where workspace_id = p_workspace and person_id = p_person and app = p_app
    order by created_at desc, id desc offset 10);
  return true;
end $$;
