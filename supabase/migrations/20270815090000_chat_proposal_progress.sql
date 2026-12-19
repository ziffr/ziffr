-- Chat Proposals, ticket 3 (spec 0123; GLOSSARY: Chat Proposal): what a claimed proposal has already written, kept item by item, so that a
-- press that is retried while the proposal is still "running" carries on after the last item and never records a value twice. It does for a
-- proposal what an Idempotency-Key does for an Access Key (the observations route's `once`), which a chat has no key for. Compact on purpose:
-- per item the Metric's slug, the status and the period's first day, never a value or a word of the core. Written by the server's own
-- functions only (row level security on, no browser role). Add-only.
create table chat_proposal_progress (
  proposal_id uuid primary key references chat_proposals(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  -- Who runs the proposal now: a taker gets a new owner, and the one that was running can then write no more progress.
  owner uuid not null,
  progress jsonb not null default '[]'::jsonb check (jsonb_typeof(progress) = 'array' and octet_length(progress::text) <= 8000),
  progress_at timestamptz not null default now()
);
alter table chat_proposal_progress enable row level security;
revoke all on table chat_proposal_progress from public, anon, authenticated;
select attach_demo_guard('chat_proposal_progress');
create trigger practice_refuses before insert or update on chat_proposal_progress for each row execute function practice_refuses();
insert into demo_closed_tables (table_name, reason) values
  ('chat_proposal_progress', 'The demo asks no questions with a Model Key, so nothing is proposed (spec 0123).')
on conflict (table_name) do nothing;

-- Starts, or takes over, the run of a claimed proposal, in one locked step. Answers {progress, resumed}: the items an earlier run took
-- (empty for the first), or null when another run still makes progress (it wrote within p_stale seconds): the caller must not run.
create function chat_proposal_progress_start(p_id uuid, p_workspace uuid, p_owner uuid, p_stale integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r chat_proposal_progress%rowtype;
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
  update chat_proposal_progress set owner = p_owner, progress_at = now() where proposal_id = p_id;
  return jsonb_build_object('progress', r.progress, 'resumed', true);
end $$;
revoke all on function chat_proposal_progress_start(uuid, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function chat_proposal_progress_start(uuid, uuid, uuid, integer) to service_role;

-- Adds item number p_index (counted from 0) for the run that owns the proposal, only in order. False when the run lost the proposal or the
-- item is not the next one: it must stop and write nothing more. Also the heartbeat: it moves progress_at.
create function chat_proposal_progress_append(p_id uuid, p_owner uuid, p_index integer, p_item jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  hit integer;
begin
  update chat_proposal_progress
     set progress = progress || jsonb_build_array(p_item), progress_at = now()
   where proposal_id = p_id and owner = p_owner and jsonb_array_length(progress) = p_index;
  get diagnostics hit = row_count;
  return hit = 1;
end $$;
revoke all on function chat_proposal_progress_append(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function chat_proposal_progress_append(uuid, uuid, integer, jsonb) to service_role;

-- Whether this run still owns the proposal (asked before each item, as `once` does): a run another has taken over stops.
create function chat_proposal_progress_alive(p_id uuid, p_owner uuid) returns boolean
language sql security definer set search_path = public as $$
  select exists (select 1 from chat_proposal_progress where proposal_id = p_id and owner = p_owner);
$$;
revoke all on function chat_proposal_progress_alive(uuid, uuid) from public, anon, authenticated;
grant execute on function chat_proposal_progress_alive(uuid, uuid) to service_role;
