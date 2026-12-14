-- Review of #3031 (spec 0114a): two ways a stale billing state could survive. Add-only follow-up of 20270731000000.
-- 1. An open offer remembers who made it (`offered_by`), and is accepted only while that person may still offer; a block clears
--    the offer too, not only the holder (unblocking revives nothing).
-- 2. Deleting a Workspace clears the holder and offer of a person who held a role only there. The membership triggers cannot do it
--    (the Workspace row may already be gone in the cascade), so a BEFORE DELETE trigger on workspaces looks at the other Workspaces.
alter table organisation_billing add column offered_by text references profiles(id) on delete set null;
insert into person_references (table_name, column_name, treatment, erasing) values ('organisation_billing', 'offered_by', 'erased', 'value');

create or replace function organisation_billing_offer(p_org uuid, p_from text, p_to text) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('organisation_billing:' || p_org::text));
  if exists (select 1 from organisations o where o.id = p_org and o.implicit) or not exists (select 1 from organisations o where o.id = p_org) then return 'implicit'; end if;
  if not organisation_billing_may_offer(p_org, p_from) then return 'not_holder'; end if;
  if not organisation_person_holds_role(p_org, p_to) then return 'not_eligible'; end if;
  insert into organisation_billing (organisation_id, pending_billing_owner_id, offered_by) values (p_org, p_to, p_from)
    on conflict (organisation_id) do update set pending_billing_owner_id = excluded.pending_billing_owner_id, offered_by = excluded.offered_by, updated_at = now();
  return 'ok';
end $$;

create or replace function organisation_billing_accept(p_org uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('organisation_billing:' || p_org::text));
  update organisation_billing set billing_owner_id = p_person, pending_billing_owner_id = null, offered_by = null, updated_at = now()
    where organisation_id = p_org and pending_billing_owner_id = p_person and offered_by is not null
      and organisation_billing_may_offer(p_org, offered_by) and organisation_person_holds_role(p_org, p_person);
  get diagnostics n = row_count;
  return n > 0;
end $$;

create or replace function organisation_billing_withdraw(p_org uuid, p_person text) returns text
language plpgsql security definer set search_path = public as $$
declare was text;
begin
  perform pg_advisory_xact_lock(hashtext('organisation_billing:' || p_org::text));
  if not organisation_billing_may_offer(p_org, p_person) then raise exception 'not_holder'; end if;
  select pending_billing_owner_id into was from organisation_billing where organisation_id = p_org;
  update organisation_billing set pending_billing_owner_id = null, offered_by = null, updated_at = now() where organisation_id = p_org and pending_billing_owner_id is not null;
  return was;
end $$;

create or replace function organisation_billing_person_left(p_org uuid, p_person text, p_blocked boolean) returns void
language plpgsql security definer set search_path = public as $$
declare cleared int;
begin
  if p_org is null then return; end if;
  if not p_blocked and organisation_person_holds_role(p_org, p_person) then return; end if;
  update organisation_billing set billing_owner_id = null, updated_at = now() where organisation_id = p_org and billing_owner_id = p_person;
  get diagnostics cleared = row_count;
  if cleared > 0 then
    insert into organisation_log (organisation_id, kind, actor_id, subject_person_id) values (p_org, 'Billing default changed', null, p_person);
  end if;
  -- An offer to the person, or made by them, ends with their role; a block ends it too (it is made again after unblocking).
  update organisation_billing set pending_billing_owner_id = null, offered_by = null, updated_at = now()
    where organisation_id = p_org and (pending_billing_owner_id = p_person or offered_by = p_person);
end $$;

-- A Workspace is deleted: whoever held a role in the Organisation only through it no longer does.
create function organisation_billing_workspace_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
declare b record; p text;
begin
  for b in select * from organisation_billing where organisation_id = old.organisation_id loop
    foreach p in array array[b.billing_owner_id, b.pending_billing_owner_id, b.offered_by] loop
      continue when p is null;
      continue when exists (select 1 from organisation_admins a where a.organisation_id = old.organisation_id and a.person_id = p);
      continue when exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id
        where w.organisation_id = old.organisation_id and w.id <> old.id and m.user_id = p and m.role in ('owner', 'admin', 'member'));
      update organisation_billing set billing_owner_id = null, updated_at = now() where organisation_id = old.organisation_id and billing_owner_id = p;
      if found then
        insert into organisation_log (organisation_id, kind, actor_id, subject_person_id) values (old.organisation_id, 'Billing default changed', null, p);
      end if;
      update organisation_billing set pending_billing_owner_id = null, offered_by = null, updated_at = now()
        where organisation_id = old.organisation_id and (pending_billing_owner_id = p or offered_by = p);
    end loop;
  end loop;
  return old;
end $$;
revoke all on function organisation_billing_workspace_deleted() from public, anon, authenticated;
create trigger organisation_billing_workspace_delete before delete on workspaces for each row execute function organisation_billing_workspace_deleted();
