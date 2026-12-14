-- Review of #3031 (spec 0114a): any Organisation Admin could take billing from the default holder without asking, because "nobody was
-- ever named" and "the named holder has left" counted as one case. Add-only follow-up of 20270731000100.
-- `holder_left_at` records that a stored holder has since left (or lost the role); it is set when the holder is cleared and emptied
-- when a new holder is set. Who may offer: the stored holder while they hold a role; else, when a holder has left, any Admin; else
-- (nothing was ever stored) only the effective holder, the first Organisation Admin. An offer to oneself needs the same standing.
alter table organisation_billing add column holder_left_at timestamptz;

create or replace function organisation_billing_may_offer(p_org uuid, p_person text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(case
    when organisation_billing_stored_holder(p_org) is not null then organisation_billing_stored_holder(p_org) = p_person
    when exists (select 1 from organisation_billing b where b.organisation_id = p_org and b.holder_left_at is not null) then
      exists (select 1 from organisation_admins a where a.organisation_id = p_org and a.person_id = p_person) and not organisation_blocked(p_org, p_person)
    else organisation_effective_billing_owner(p_org) = p_person end, false)
$$;

create or replace function organisation_billing_offer(p_org uuid, p_from text, p_to text) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('organisation_billing:' || p_org::text));
  if exists (select 1 from organisations o where o.id = p_org and o.implicit) or not exists (select 1 from organisations o where o.id = p_org) then return 'implicit'; end if;
  if not organisation_billing_may_offer(p_org, p_from) then return 'not_holder'; end if;
  -- Nobody offers billing to themselves unless they already hold it: an Admin does not take it that way.
  if p_to = p_from and organisation_effective_billing_owner(p_org) is distinct from p_from then return 'not_holder'; end if;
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
  update organisation_billing set billing_owner_id = p_person, pending_billing_owner_id = null, offered_by = null, holder_left_at = null, updated_at = now()
    where organisation_id = p_org and pending_billing_owner_id = p_person and offered_by is not null
      and organisation_billing_may_offer(p_org, offered_by) and organisation_person_holds_role(p_org, p_person);
  get diagnostics n = row_count;
  return n > 0;
end $$;

create or replace function organisation_billing_first_buyer(p_org uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('organisation_billing:' || p_org::text));
  if not exists (select 1 from organisations o where o.id = p_org and not o.implicit and not o.paid_plan) then return false; end if;
  if organisation_billing_stored_holder(p_org) is not null then return false; end if;
  if not exists (select 1 from organisation_admins a where a.organisation_id = p_org and a.person_id = p_person) or organisation_blocked(p_org, p_person) then return false; end if;
  insert into organisation_billing (organisation_id, billing_owner_id) values (p_org, p_person)
    on conflict (organisation_id) do update set billing_owner_id = excluded.billing_owner_id, pending_billing_owner_id = null, offered_by = null, holder_left_at = null, updated_at = now();
  return true;
end $$;

create or replace function organisation_billing_person_left(p_org uuid, p_person text, p_blocked boolean) returns void
language plpgsql security definer set search_path = public as $$
declare cleared int;
begin
  if p_org is null then return; end if;
  if not p_blocked and organisation_person_holds_role(p_org, p_person) then return; end if;
  update organisation_billing set billing_owner_id = null, holder_left_at = now(), updated_at = now() where organisation_id = p_org and billing_owner_id = p_person;
  get diagnostics cleared = row_count;
  -- The Organisation may itself be going away in the same statement: then there is nobody to write the line for.
  if cleared > 0 and exists (select 1 from organisations o where o.id = p_org) then
    insert into organisation_log (organisation_id, kind, actor_id, subject_person_id) values (p_org, 'Billing default changed', null, p_person);
  end if;
  update organisation_billing set pending_billing_owner_id = null, offered_by = null, updated_at = now()
    where organisation_id = p_org and (pending_billing_owner_id = p_person or offered_by = p_person);
end $$;

create or replace function organisation_billing_workspace_deleted() returns trigger
language plpgsql security definer set search_path = public as $$
declare b record; p text;
begin
  for b in select * from organisation_billing where organisation_id = old.organisation_id loop
    foreach p in array array[b.billing_owner_id, b.pending_billing_owner_id, b.offered_by] loop
      continue when p is null;
      continue when exists (select 1 from organisation_admins a where a.organisation_id = old.organisation_id and a.person_id = p);
      continue when exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id
        where w.organisation_id = old.organisation_id and w.id <> old.id and m.user_id = p and m.role in ('owner', 'admin', 'member'));
      update organisation_billing set billing_owner_id = null, holder_left_at = now(), updated_at = now() where organisation_id = old.organisation_id and billing_owner_id = p;
      if found and exists (select 1 from organisations o where o.id = old.organisation_id) then
        insert into organisation_log (organisation_id, kind, actor_id, subject_person_id) values (old.organisation_id, 'Billing default changed', null, p);
      end if;
      update organisation_billing set pending_billing_owner_id = null, offered_by = null, updated_at = now()
        where organisation_id = old.organisation_id and (pending_billing_owner_id = p or offered_by = p);
    end loop;
  end loop;
  return old;
end $$;

revoke all on function organisation_billing_may_offer(uuid, text), organisation_billing_offer(uuid, text, text), organisation_billing_accept(uuid, text),
  organisation_billing_first_buyer(uuid, text), organisation_billing_person_left(uuid, text, boolean), organisation_billing_workspace_deleted() from public, anon, authenticated;
grant execute on function organisation_billing_may_offer(uuid, text), organisation_billing_offer(uuid, text, text), organisation_billing_accept(uuid, text),
  organisation_billing_first_buyer(uuid, text) to service_role;
