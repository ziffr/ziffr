-- Ask Ziffr's dialog, ticket 1 (spec 0128), second review. Adds only.
--   ask_dialog_forgotten  when a person last said "forget this" in one app: a turn whose question started before that moment is refused, so an
--                         answer still being written cannot bring back what was just forgotten. Times only, no text; goes with the person.
--   ask_dialog_forget     deletes the turns and the last day of the log under the same lock as every write of that person, and notes the time.
--   ask_log_push          writes the log row of a question under that lock and refuses one that started before a "forget this".
--   ask_dialog_push       now also takes the question's start, drops that person's expired turns, and uses one lock per person.
--   ask_dialog_set_memory a shorter time deletes the older turns of the Workspace in the same transaction (the daily sweep is only the backstop).
--   ask_dialog_sweep      keeps nothing of a Workspace whose Ask Ziffr is switched off.
create table ask_dialog_forgotten (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  app text not null check (app in ('slack', 'telegram', 'teams', 'whatsapp')),
  forgotten_at timestamptz not null,
  primary key (workspace_id, person_id, app)
);
alter table ask_dialog_forgotten enable row level security;
revoke all on table ask_dialog_forgotten from public, anon, authenticated;
select attach_demo_guard('ask_dialog_forgotten');
create trigger practice_refuses before insert or update on ask_dialog_forgotten for each row execute function practice_refuses();
insert into demo_closed_tables (table_name, reason) values
  ('ask_dialog_forgotten', 'The demo asks no questions with a Model Key, so nothing is remembered or forgotten (spec 0128).')
on conflict (table_name) do nothing;
insert into person_references (table_name, column_name, treatment, erasing) values ('ask_dialog_forgotten', 'person_id', 'erased', 'row');

drop function ask_dialog_push(uuid, uuid, text, text, text, timestamptz);
create function ask_dialog_push(p_id uuid, p_workspace uuid, p_person text, p_app text, p_words text, p_delete_after timestamptz, p_started timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspace_model_keys k
    where k.workspace_id = p_workspace and k.enabled and k.ask_memory <> 'off' and k.ask_memory_ack_at is not null for share;
  if not found then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('ask_dialog:' || p_workspace::text || ':' || p_person, 0));
  if p_started is null then return false; end if;
  if exists (select 1 from ask_dialog_forgotten f where f.workspace_id = p_workspace and f.person_id = p_person and f.app = p_app and f.forgotten_at > p_started) then return false; end if;
  delete from ask_dialog_turns where workspace_id = p_workspace and person_id = p_person and delete_after < now();
  insert into ask_dialog_turns (id, workspace_id, person_id, app, words, delete_after) values (p_id, p_workspace, p_person, p_app, p_words, p_delete_after);
  delete from ask_dialog_turns where id in (
    select id from ask_dialog_turns where workspace_id = p_workspace and person_id = p_person and app = p_app
    order by created_at desc, id desc offset 10);
  return true;
end $$;
revoke all on function ask_dialog_push(uuid, uuid, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function ask_dialog_push(uuid, uuid, text, text, text, timestamptz, timestamptz) to service_role;

create function ask_dialog_forget(p_workspace uuid, p_person text, p_app text, p_log_since timestamptz) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t bigint;
  l bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('ask_dialog:' || p_workspace::text || ':' || p_person, 0));
  insert into ask_dialog_forgotten (workspace_id, person_id, app, forgotten_at) values (p_workspace, p_person, p_app, now())
    on conflict (workspace_id, person_id, app) do update set forgotten_at = excluded.forgotten_at;
  with gone as (delete from ask_dialog_turns where workspace_id = p_workspace and person_id = p_person and app = p_app returning 1) select count(*) into t from gone;
  with gone as (delete from ask_log where workspace_id = p_workspace and person_id = p_person and asked_at >= p_log_since returning 1) select count(*) into l from gone;
  return jsonb_build_object('turns', t, 'log', l);
end $$;
revoke all on function ask_dialog_forget(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function ask_dialog_forget(uuid, text, text, timestamptz) to service_role;

create function ask_log_push(p_id uuid, p_workspace uuid, p_person text, p_words text, p_started timestamptz) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('ask_dialog:' || p_workspace::text || ':' || p_person, 0));
  if p_started is null then return false; end if;
  -- "Forget this" in any app clears the person's log of the last day in every app, so any of their times counts.
  if exists (select 1 from ask_dialog_forgotten f where f.workspace_id = p_workspace and f.person_id = p_person and f.forgotten_at > p_started) then return false; end if;
  insert into ask_log (id, workspace_id, person_id, words) values (p_id, p_workspace, p_person, p_words);
  return true;
end $$;
revoke all on function ask_log_push(uuid, uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function ask_log_push(uuid, uuid, text, text, timestamptz) to service_role;

create or replace function ask_dialog_set_memory(p_workspace uuid, p_memory text, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if p_memory not in ('off', '1h', '24h', '7d') then raise exception 'Not a Memory choice'; end if;
  update workspace_model_keys set ask_memory = p_memory,
    ask_memory_ack_at = coalesce(ask_memory_ack_at, now()),
    ask_memory_ack_by = case when ask_memory_ack_at is null then p_person else ask_memory_ack_by end
    where workspace_id = p_workspace;
  if not found then return false; end if;
  -- Off deletes everything now; a shorter time deletes what is older than it now, in the same transaction.
  delete from ask_dialog_turns where workspace_id = p_workspace
    and (p_memory = 'off' or created_at < now() - (case p_memory when '1h' then interval '1 hour' when '24h' then interval '24 hours' else interval '7 days' end));
  return true;
end $$;

create or replace function ask_dialog_sweep() returns bigint
language plpgsql security definer set search_path = public as $$
declare
  n bigint;
begin
  delete from ask_dialog_forgotten where forgotten_at < now() - interval '2 days';
  with gone as (
    delete from ask_dialog_turns t
    where t.delete_after < now()
       or not exists (select 1 from workspace_model_keys k where k.workspace_id = t.workspace_id and k.enabled and k.ask_memory <> 'off' and k.ask_memory_ack_at is not null)
       or t.created_at < now() - (select case k.ask_memory when '1h' then interval '1 hour' when '24h' then interval '24 hours' else interval '7 days' end
                                  from workspace_model_keys k where k.workspace_id = t.workspace_id)
    returning 1)
  select count(*) into n from gone;
  return n;
end $$;
