-- "Organisation Admins may add people here without asking" (spec 0114, ticket 7): one switch per Workspace, off by default, changed
-- only by an Owner of the Workspace (the core checks). `org_auto_add_by` is the Owner who switched it on: the invitation function runs
-- as that Owner for an add that is approved at once. Not the demo's: the Organisation screens never exist for the demo.
alter table workspaces
  add column if not exists org_auto_add boolean not null default false,
  add column if not exists org_auto_add_by text;

-- Erasing a person (spec 0104): an opaque id; when that person is erased the switch is no longer usable (the core needs a current Owner).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('workspaces', 'org_auto_add_by', 'kept', null);

-- The people an at-once add counted against the hourly limits (people, not requests), set when the row is claimed.
alter table organisation_request_workspaces add column if not exists auto_people integer not null default 0;
create index if not exists organisation_request_workspaces_auto_idx on organisation_request_workspaces (workspace_id, decided_at) where auto_people > 0;
-- Set when the system switched the setting off (the Owner left, was demoted or removed); the core writes the Audit Log line next.
alter table workspaces add column if not exists org_auto_add_audit_due boolean not null default false;

-- The switch belongs to the Owner who switched it on: when that person is no longer an Owner of the Workspace (removed, demoted, left)
-- it is off again, in the same transaction, and the Organisation Log says so. A Workspace being deleted finds no row and writes nothing.
create function org_auto_add_clear_for_member() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid;
begin
  if tg_op = 'UPDATE' and new.role = 'owner' then return new; end if;
  update workspaces set org_auto_add = false, org_auto_add_by = null, org_auto_add_audit_due = true
    where id = old.workspace_id and org_auto_add and org_auto_add_by = old.user_id returning organisation_id into v_org;
  if found and v_org is not null then
    insert into organisation_log (organisation_id, kind, actor_id, subject_person_id, workspace_id, details)
      values (v_org, 'Adding without asking off', null, old.user_id, old.workspace_id, '{"by_system": true}'::jsonb);
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function org_auto_add_clear_for_member() from public, anon, authenticated;
create trigger org_auto_add_clear_delete after delete on memberships for each row execute function org_auto_add_clear_for_member();
create trigger org_auto_add_clear_role after update of role on memberships for each row when (old.role = 'owner' and new.role <> 'owner') execute function org_auto_add_clear_for_member();

-- Claims one waiting request row as approved by the Owners' switch, only if there is room: the people already added at once in the last
-- hour (the addresses, not the requests) for this Admin and for this Workspace, plus this request's, stay within the limits. One lock per
-- Workspace makes the check and the claim one step, so parallel requests cannot pass the limit together. Owners' own approvals never come here.
create function claim_org_auto_add(p_row bigint, p_workspace uuid, p_org uuid, p_owner text, p_admin text, p_per_admin int, p_per_workspace int)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_n int; v_admin int; v_ws int;
begin
  -- Always in this order (Admin, then Workspace): one Admin's parallel requests to several Workspaces cannot pass the per-Admin limit together.
  perform pg_advisory_xact_lock(hashtext('org_auto_add_admin:' || p_admin));
  perform pg_advisory_xact_lock(hashtext('org_auto_add:' || p_workspace::text));
  if not exists (select 1 from workspaces w where w.id = p_workspace and w.org_auto_add and w.org_auto_add_by = p_owner and w.organisation_id = p_org)
     or not exists (select 1 from memberships m where m.workspace_id = p_workspace and m.user_id = p_owner and m.role = 'owner')
     or person_blocked_in(p_owner, p_workspace) then return false; end if;
  select r.address_count into v_n from organisation_request_workspaces rw join organisation_requests r on r.id = rw.request_id
    where rw.id = p_row and rw.workspace_id = p_workspace and rw.state = 'waiting' and r.kind = 'add' and r.requested_by = p_admin and r.organisation_id = p_org;
  if v_n is null then return false; end if;
  select coalesce(sum(rw.auto_people), 0) into v_ws from organisation_request_workspaces rw
    where rw.workspace_id = p_workspace and rw.auto_people > 0 and rw.decided_at >= now() - interval '1 hour';
  select coalesce(sum(rw.auto_people), 0) into v_admin from organisation_request_workspaces rw join organisation_requests r on r.id = rw.request_id
    where rw.auto_people > 0 and rw.decided_at >= now() - interval '1 hour' and r.requested_by = p_admin;
  if v_ws + v_n > p_per_workspace or v_admin + v_n > p_per_admin then return false; end if;
  update organisation_request_workspaces set state = 'approved', decided_by = p_owner, decided_at = now(), auto_people = v_n
    where id = p_row and state = 'waiting';
  return found;
end $$;
revoke execute on function claim_org_auto_add(bigint, uuid, uuid, text, text, int, int) from public, anon, authenticated;
grant execute on function claim_org_auto_add(bigint, uuid, uuid, text, text, int, int) to service_role;
