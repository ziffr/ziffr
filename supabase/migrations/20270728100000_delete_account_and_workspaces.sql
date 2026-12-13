-- Delete account and its Workspaces (issue 2946 part 2; spec 0071; GLOSSARY: Deleted person, Installation Admin). The
-- Installation Admin's request to delete a person's account (account_deletions, seven days, Keep my account) gets a second
-- mode: 'account_and_workspaces' also deletes the Workspaces the person is the ONLY Owner of, when the day comes. The plan
-- (which Workspaces) is stored with the request and decided again by the job; the admin's reason is stored for the audit
-- and never shown to the people. While such a request stands, the Workspaces in its plan take no new Metrics, values,
-- dashboards or decks ("closing"): the rule is read from the request itself, so keeping or cancelling it ends the closing
-- with nothing else to undo. Nothing here has a workspace_id column on account_deletions, so the demo guard does not apply.
alter table account_deletions
  add column mode text not null default 'account_only' check (mode in ('account_only', 'account_and_workspaces')),
  add column plan_workspace_ids uuid[] not null default '{}',
  add column reason text check (reason is null or char_length(reason) <= 300);

-- Whether a Workspace is in the plan of a waiting request to delete an account with its Workspaces.
create function workspace_closing_for_deletion(p_workspace uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from account_deletions d
    where d.confirmed_at is not null and d.mode = 'account_and_workspaces' and p_workspace = any (d.plan_workspace_ids));
$$;
revoke all on function workspace_closing_for_deletion(uuid) from public, anon, authenticated;

create function refuse_new_content_while_closing() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if workspace_closing_for_deletion(new.workspace_id) then
    raise exception 'This Workspace is closing: its Owner''s account is being deleted, so it takes no new content.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function refuse_new_content_while_closing() from public, anon, authenticated;

create trigger metrics_closing before insert on metrics for each row execute function refuse_new_content_while_closing();
create trigger observations_closing before insert on observations for each row execute function refuse_new_content_while_closing();
create trigger dashboards_closing before insert on dashboards for each row execute function refuse_new_content_while_closing();
create trigger decks_closing before insert on decks for each row execute function refuse_new_content_while_closing();

-- delete_workspace_now as in 20270529090100, for the run of "Delete account and its Workspaces": it also refuses, under the
-- Workspace's row lock, when another Owner has joined since the plan was made (the Workspace is then only left, not deleted).
create function delete_workspace_now_if_sole(p_workspace uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where id = p_workspace and id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and practice_for is null and closed_by_admin_at is null for update;
  if not found then return false; end if;
  perform 1 from memberships where workspace_id = p_workspace and user_id = p_person and role = 'owner' for update;
  if not found then return false; end if;
  if exists (select 1 from memberships where workspace_id = p_workspace and role = 'owner' and user_id <> p_person) then return false; end if;
  if exists (select 1 from workspace_limits where workspace_id = p_workspace and set_by = 'cloud') then return false; end if;
  if workspace_holds_paid_plan(p_workspace) then return false; end if;
  update workspaces set keyed_at = coalesce(keyed_at, now()) where id = p_workspace;
  delete from workspace_keys where workspace_id = p_workspace;
  if not exists (select 1 from installation_audit_events where kind = 'workspace.key_destroyed' and subject = p_workspace::text) then
    insert into installation_audit_events (actor_id, actor_name, kind, subject) values (null, 'Ziffr', 'workspace.key_destroyed', p_workspace::text);
  end if;
  delete from workspaces where id = p_workspace;
  insert into installation_audit_events (actor_id, actor_name, kind, subject)
    values (left(p_person, 64), coalesce((select left(nullif(btrim(name), ''), 120) from profiles where id = p_person), 'Someone'), 'workspace.deleted_now', p_workspace::text);
  return true;
end $$;
revoke execute on function delete_workspace_now_if_sole(uuid, text) from public, anon, authenticated;
grant execute on function delete_workspace_now_if_sole(uuid, text) to service_role;
