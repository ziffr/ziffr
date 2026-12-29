-- An Installation Admin ends a running trial now (spec 0084 ticket B9; GLOSSARY: Trial Workspace, Installation Admin).
-- The function decides and records in one step: the trial's end is brought forward to a moment from now, long enough for
-- the core to tell its Owner while a message still leaves it; the core then ends it, and if it stops half-way the hourly
-- cleanup does. What the end means (closed and later deleted, or kept) is the trial's ordinary end, unchanged.
-- Only a running trial: never the demo or a Practice Workspace, never one that is closed, cancelled, being deleted or
-- closed by an Installation Admin, and never one that holds a plan of Ziffr Cloud's (a paid Workspace is not a trial to end).
-- Only the service role calls it.

-- The hourly number of an Installation Admin's actions now counts this one too.
create or replace function installation_action_free(p_actor text, p_limit int) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('installation:action:' || p_actor));
  return (select count(*) from installation_audit_events
    where actor_id = p_actor and kind in ('user.blocked', 'user.unblocked', 'user.signed_out', 'workspace.trial_extended', 'workspace.trial_ended') and at > now() - interval '1 hour') < p_limit;
end $$;

create or replace function installation_end_trial(p_actor text, p_actor_on_server boolean, p_actor_name text, p_workspace uuid, p_grace_days int, p_limit int)
returns table (result text, members_told boolean) language plpgsql security definer set search_path = public as $$
declare w record;
begin
  if not coalesce(p_actor_on_server, false) and not exists (select 1 from installation_admins where person_id = p_actor) then
    return query select 'forbidden'::text, false; return;
  end if;
  if not installation_action_free(p_actor, p_limit) then return query select 'limit'::text, false; return; end if;
  select x.id, x.trial_ends_at, x.trial_closed_at, x.trial_kept_at, x.closed_because, x.closed_by_admin_at, x.deleting_at, x.practice_for, x.trial_reminded_at, x.organisation_id
    into w from workspaces x where x.id = p_workspace for update;
  if not found or w.practice_for is not null or w.id = 'd3e00000-0000-4000-8000-000000000001'::uuid then return query select 'gone'::text, false; return; end if;
  if w.trial_ends_at is null or w.trial_ends_at <= now() or w.trial_closed_at is not null or w.trial_kept_at is not null
    or w.closed_because is not null or w.closed_by_admin_at is not null or w.deleting_at is not null then
    return query select 'not_running'::text, false; return;
  end if;
  -- A plan shows as a limit of Ziffr Cloud's on the Workspace, or as a paying Organisation (a paid plan or a pushed Size).
  if exists (select 1 from workspace_limits l where l.workspace_id = p_workspace and l.set_by = 'cloud') or organisation_is_paying(w.organisation_id) then
    return query select 'plan'::text, false; return;
  end if;
  -- No reminder is marked here: the core claims them as it sends the notice, and if it stops first the hourly job finds
  -- the trial inside its last reminder's time and tells the Owner.
  update workspaces set trial_ends_at = least(trial_ends_at, now() + interval '90 minutes'), trial_grace_days = coalesce(trial_grace_days, p_grace_days)
    where id = p_workspace;
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    values (left(p_actor, 64), coalesce(nullif(left(trim(p_actor_name), 120), ''), 'Someone'), 'workspace.trial_ended', p_workspace::text);
  return query select 'ok'::text, w.trial_reminded_at is not null;
end $$;

revoke execute on function installation_action_free(text, int), installation_end_trial(text, boolean, text, uuid, int, int) from public, anon, authenticated;
grant execute on function installation_action_free(text, int), installation_end_trial(text, boolean, text, uuid, int, int) to service_role;
