-- Deleting a Workspace on request (spec 0084 decision 6, ticket B10; spec 0071; GLOSSARY: Workspace Deletion Request). An Owner
-- of the Workspace, or an Installation Admin, asks; the request waits seven days (the check below makes a shorter wait
-- impossible, whoever asks), its Owners are emailed and may cancel, and the job decides again on the day. The row goes with
-- the Workspace; the Installation's audit keeps its id, never its name. Service role only.
create table workspace_deletions (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  -- Who asked: a person's id, emptied when that person is erased.
  requested_by text references profiles(id) on delete set null,
  by_installation_admin boolean not null,
  requested_at timestamptz not null default now(),
  -- Always seven days from the request, set here and never by the core.
  run_at timestamptz not null default (now() + interval '7 days'),
  reminder_sent_at timestamptz,
  run_started_at timestamptz,
  check (run_at >= requested_at + interval '7 days')
);
alter table workspace_deletions enable row level security;
revoke all on table workspace_deletions from public, anon, authenticated;
select attach_demo_guard('public.workspace_deletions');
insert into demo_closed_tables (table_name, reason) values
  ('workspace_deletions', 'The demo and Practice Workspaces are never deleted on request: the core refuses them.');
insert into person_references (table_name, column_name, treatment, erasing) values
  ('workspace_deletions', 'requested_by', 'erased', 'value');

-- Deletes a Workspace whose request is due, in one step under its row lock, only while it still may be: the demo, a
-- Practice Workspace, a paid Size and a request that is not yet due or was cancelled are left as they are. First the key (spec 0028), with
-- the audit line by id, then the Workspace, whose rows go with it, and one line that it was deleted on request.
create function delete_requested_workspace(p_workspace uuid) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where id = p_workspace and id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and practice_for is null for update;
  if not found then return false; end if;
  -- The request row is locked too, so a cancel at the same moment either comes first (nothing is found here) or waits.
  perform 1 from workspace_deletions where workspace_id = p_workspace and run_at <= now() for update;
  if not found then return false; end if;
  -- A Size paid through Ziffr Cloud ends the request; checked here, under the lock, not only before.
  if exists (select 1 from workspace_limits where workspace_id = p_workspace and set_by = 'cloud') then
    delete from workspace_deletions where workspace_id = p_workspace;
    return false;
  end if;
  update workspaces set keyed_at = coalesce(keyed_at, now()) where id = p_workspace;
  delete from workspace_keys where workspace_id = p_workspace;
  if not exists (select 1 from installation_audit_events where kind = 'workspace.key_destroyed' and subject = p_workspace::text) then
    insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.key_destroyed', p_workspace::text);
  end if;
  delete from workspaces where id = p_workspace;
  insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.deleted_requested', p_workspace::text);
  return true;
end $$;
revoke execute on function delete_requested_workspace(uuid) from public, anon, authenticated;
grant execute on function delete_requested_workspace(uuid) to service_role;
