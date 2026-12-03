-- An Installation Admin closes and reopens a Workspace (spec 0066 follow-up; GLOSSARY: Closed Workspace, Installation
-- Admin). Closed is not a trial's end: nothing is deleted after any number of days, nothing is revoked, and reopening
-- gives everything back as it was. While it is closed nobody signs in to it and nothing acts for it (keys and Feeds,
-- View Links, mail, chat, Webhooks): the core asks `closed_by_admin_at` wherever it asks whether a trial has ended.
--   closed_by_admin_at  when it was closed; null while it is open
--   closed_contact      who its members are told to ask, as the Installation Admin wrote it (plain text, never read as markup)
-- Only the service role calls the functions; each checks again that the actor is an Installation Admin and records the
-- change in the Installation's audit with the Workspace's id, never its name.
alter table workspaces
  add column closed_by_admin_at timestamptz,
  add column closed_contact text check (closed_contact is null or char_length(closed_contact) between 1 and 120);

create or replace function installation_close_workspace(p_actor text, p_actor_on_server boolean, p_actor_name text, p_workspace uuid, p_contact text, p_limit int)
returns text language plpgsql security definer set search_path = public as $$
declare w record;
begin
  if not coalesce(p_actor_on_server, false) and not exists (select 1 from installation_admins where person_id = p_actor) then return 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtext('installation:action:' || p_actor));
  if (select count(*) from installation_audit_events where actor_id = p_actor and kind in ('workspace.closed', 'workspace.reopened') and at > now() - interval '1 hour') >= p_limit then return 'limit'; end if;
  select x.id, x.practice_for, x.closed_by_admin_at into w from workspaces x where x.id = p_workspace for update;
  if not found or w.practice_for is not null or w.id = 'd3e00000-0000-4000-8000-000000000001'::uuid then return 'gone'; end if;
  if w.closed_by_admin_at is not null then return 'unchanged'; end if;
  if p_contact is null or char_length(trim(p_contact)) not between 1 and 120 then return 'contact'; end if;
  update workspaces set closed_by_admin_at = now(), closed_contact = trim(p_contact) where id = p_workspace;
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    values (left(p_actor, 64), coalesce(nullif(left(trim(p_actor_name), 120), ''), 'Someone'), 'workspace.closed', p_workspace::text);
  return 'ok';
end $$;

create or replace function installation_reopen_workspace(p_actor text, p_actor_on_server boolean, p_actor_name text, p_workspace uuid, p_limit int)
returns text language plpgsql security definer set search_path = public as $$
declare w record;
begin
  if not coalesce(p_actor_on_server, false) and not exists (select 1 from installation_admins where person_id = p_actor) then return 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtext('installation:action:' || p_actor));
  if (select count(*) from installation_audit_events where actor_id = p_actor and kind in ('workspace.closed', 'workspace.reopened') and at > now() - interval '1 hour') >= p_limit then return 'limit'; end if;
  select x.id, x.closed_by_admin_at into w from workspaces x where x.id = p_workspace for update;
  if not found then return 'gone'; end if;
  if w.closed_by_admin_at is null then return 'unchanged'; end if;
  update workspaces set closed_by_admin_at = null, closed_contact = null where id = p_workspace;
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    values (left(p_actor, 64), coalesce(nullif(left(trim(p_actor_name), 120), ''), 'Someone'), 'workspace.reopened', p_workspace::text);
  return 'ok';
end $$;

-- Deleting a person's account counts against an hourly limit per Installation Admin. The limit and the audit row are one step
-- under the same lock the close and reopen functions take, and the row is written before the erasure, so two calls at once
-- cannot both pass the limit and a failed erasure still leaves its trace (the audit is add-only: the caller adds a second row,
-- user.deleted or user.delete_failed). Only the first rows, user.deleting, count towards the limit. Returns 'ok', 'limit' or 'forbidden'.
create or replace function installation_reserve_user_deletion(p_actor text, p_actor_name text, p_actor_on_server boolean, p_limit int)
returns text language plpgsql security definer set search_path = public as $$
begin
  if not coalesce(p_actor_on_server, false) and not exists (select 1 from installation_admins where person_id = p_actor) then return 'forbidden'; end if;
  perform pg_advisory_xact_lock(hashtext('installation:action:' || p_actor));
  if (select count(*) from installation_audit_events where actor_id = p_actor and kind = 'user.deleting' and at > now() - interval '1 hour') >= p_limit then return 'limit'; end if;
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    values (left(p_actor, 64), coalesce(nullif(left(trim(p_actor_name), 120), ''), 'Someone'), 'user.deleting', null);
  return 'ok';
end $$;

-- A closed Workspace is nobody's use, so it must never look unused: the three functions of the cleanup of unused
-- Workspaces (replacing 20270208090000) leave it alone, as they leave a Workspace with a limit of its own.
create or replace function unused_workspace_candidates(p_days integer, p_limit integer) returns table (workspace_id uuid, step text)
language plpgsql security definer set search_path = public as $$
begin
  update workspaces set unused_warned_at = null where unused_warned_at is not null and unused_warned_at <= now() - make_interval(days => coalesce(unused_wait_days, 14) + 7);
  return query
    (select w.id, 'warn'::text from workspaces w
      where w.unused_warned_at is null and w.trial_ends_at is null and w.practice_for is null and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
        and w.closed_by_admin_at is null
        and w.last_used_at <= now() - make_interval(days => p_days)
        and not exists (select 1 from workspace_limits l where l.workspace_id = w.id)
        and exists (select 1 from memberships m where m.workspace_id = w.id and m.role = 'owner')
      order by w.last_used_at limit p_limit)
    union all
    (select w.id, 'delete'::text from workspaces w where deletable_as_unused(w.id, p_days) order by w.unused_warned_at limit p_limit);
end $$;

create or replace function claim_unused_warning(p_workspace uuid, p_days integer, p_wait integer default 14) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  update workspaces w set unused_warned_at = now(), unused_wait_days = least(greatest(coalesce(p_wait, 14), 7), 90)
    where w.id = p_workspace and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and w.trial_ends_at is null and w.practice_for is null
      and w.closed_by_admin_at is null
      and w.unused_warned_at is null and w.last_used_at <= now() - make_interval(days => p_days)
      and not exists (select 1 from workspace_limits l where l.workspace_id = w.id)
    returning w.id into v_id;
  return v_id is not null;
end $$;

create or replace function deletable_as_unused(p_workspace uuid, p_days integer) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workspaces w
    where w.id = p_workspace and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
      and w.practice_for is null and w.closed_by_admin_at is null
      and w.trial_ends_at is null and w.unused_warned_at is not null
      and w.unused_warned_at <= now() - make_interval(days => coalesce(w.unused_wait_days, 14))
      and w.unused_warned_at > now() - make_interval(days => coalesce(w.unused_wait_days, 14) + 7)
      and w.last_used_at <= w.unused_warned_at - make_interval(days => p_days)
      and not exists (select 1 from workspace_limits l where l.workspace_id = w.id)
      and exists (
        select 1 from deliveries d
        where d.workspace_id = w.id and d.kind = 'notice' and d.connector = 'email' and d.mail_state = 'sent'
          and d.subject = 'Your Ziffr Workspace will be deleted' and d.created_at >= w.unused_warned_at
      )
  )
$$;

revoke execute on function installation_close_workspace(text, boolean, text, uuid, text, int), installation_reopen_workspace(text, boolean, text, uuid, int) from public, anon, authenticated;
grant execute on function installation_close_workspace(text, boolean, text, uuid, text, int), installation_reopen_workspace(text, boolean, text, uuid, int) to service_role;
revoke execute on function installation_reserve_user_deletion(text, text, boolean, int) from public, anon, authenticated;
grant execute on function installation_reserve_user_deletion(text, text, boolean, int) to service_role;
