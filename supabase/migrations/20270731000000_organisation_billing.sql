-- The Billing Owner of an Organisation (spec 0114a section 1 and 3, ticket #3031; GLOSSARY: Billing Owner, Organisation, Organisation
-- Admin): one person per Organisation instead of one Owner per Workspace. Dormant: nothing reads this table yet (the gate still
-- reads workspace_billing until the Installation switch of ticket A5), and workspace_billing and organisations.plan_managed_by stay
-- untouched, so switching off is a read of the old table.
--   billing_owner_id          the person named (the first buyer, or by consent); empty = the default holds: the first Organisation Admin
--   pending_billing_owner_id  a person the holder offered billing to; cleared on accept, decline or withdrawal
-- Own table, service role only: nobody reads it by any route but the core.
create table organisation_billing (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  billing_owner_id text references profiles(id) on delete set null,
  pending_billing_owner_id text references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table organisation_billing enable row level security;
revoke all on table organisation_billing from public, anon, authenticated;

-- Erasing a person (spec 0104) empties the value; the Organisation then has the default holder.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_billing', 'billing_owner_id', 'erased', 'value'),
  ('organisation_billing', 'pending_billing_owner_id', 'erased', 'value');

-- No workspace_id and no demo rows: closed to the demo like the other Organisation tables, so the classification is complete.
insert into demo_closed_tables (table_name, reason) values
  ('organisation_billing', 'Billing belongs to the Organisation; nobody pays for the demo and the implicit Organisation holds no Plan (spec 0114a).')
on conflict (table_name) do nothing;

-- Whether the person holds a role in the Organisation (Organisation Admin, or Owner, Admin or Member of one of its Workspaces; a
-- Guest does not) and is not blocked there. The one test for "may hold or be offered billing".
create function organisation_person_holds_role(p_org uuid, p_person text) returns boolean
language sql stable security definer set search_path = public as $$
  select not organisation_blocked(p_org, p_person) and (
    exists (select 1 from organisation_admins a where a.organisation_id = p_org and a.person_id = p_person)
    or exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id
               where w.organisation_id = p_org and m.user_id = p_person and m.role in ('owner', 'admin', 'member')))
$$;

-- The stored Billing Owner while they still hold a role, else null (the default then holds).
create function organisation_billing_stored_holder(p_org uuid) returns text
language sql stable security definer set search_path = public as $$
  select b.billing_owner_id from organisation_billing b
  where b.organisation_id = p_org and b.billing_owner_id is not null and organisation_person_holds_role(p_org, b.billing_owner_id)
$$;

-- The effective Billing Owner: the stored one while they hold a role, else the first Organisation Admin who is not blocked. Null for
-- the implicit Organisation (it holds no Plan) and for one without an Admin.
create function organisation_effective_billing_owner(p_org uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from organisations o where o.id = p_org and o.implicit) then null else coalesce(
    organisation_billing_stored_holder(p_org),
    (select a.person_id from organisation_admins a where a.organisation_id = p_org and not organisation_blocked(p_org, a.person_id)
     order by a.created_at, a.person_id limit 1)) end
$$;

-- Who may offer or withdraw: the stored holder while they hold a role; when there is none, any Organisation Admin (not blocked).
-- An Admin never takes billing from a holder who is still there.
create function organisation_billing_may_offer(p_org uuid, p_person text) returns boolean
language sql stable security definer set search_path = public as $$
  select case when organisation_billing_stored_holder(p_org) is not null then organisation_billing_stored_holder(p_org) = p_person
    else exists (select 1 from organisation_admins a where a.organisation_id = p_org and a.person_id = p_person) and not organisation_blocked(p_org, p_person) end
$$;

-- Offer: written under a lock per Organisation together with the checks, so an accept in between is not undone and two answers
-- cannot both stand. 'ok', 'not_holder' (the caller may not offer), 'not_eligible' (the person offered holds no role) or 'implicit'.
create function organisation_billing_offer(p_org uuid, p_from text, p_to text) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('organisation_billing:' || p_org::text));
  if exists (select 1 from organisations o where o.id = p_org and o.implicit) or not exists (select 1 from organisations o where o.id = p_org) then return 'implicit'; end if;
  if not organisation_billing_may_offer(p_org, p_from) then return 'not_holder'; end if;
  if not organisation_person_holds_role(p_org, p_to) then return 'not_eligible'; end if;
  insert into organisation_billing (organisation_id, pending_billing_owner_id) values (p_org, p_to)
    on conflict (organisation_id) do update set pending_billing_owner_id = excluded.pending_billing_owner_id, updated_at = now();
  return 'ok';
end $$;

-- Accept: only the person offered, and only while they hold a role and are not blocked. True when it wrote.
create function organisation_billing_accept(p_org uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('organisation_billing:' || p_org::text));
  update organisation_billing set billing_owner_id = p_person, pending_billing_owner_id = null, updated_at = now()
    where organisation_id = p_org and pending_billing_owner_id = p_person and organisation_person_holds_role(p_org, p_person);
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- Withdraw: clears the offer that was read, only if the caller may offer. Returns the person who had been offered, or null.
create function organisation_billing_withdraw(p_org uuid, p_person text) returns text
language plpgsql security definer set search_path = public as $$
declare was text;
begin
  perform pg_advisory_xact_lock(hashtext('organisation_billing:' || p_org::text));
  if not organisation_billing_may_offer(p_org, p_person) then raise exception 'not_holder'; end if;
  select pending_billing_owner_id into was from organisation_billing where organisation_id = p_org;
  update organisation_billing set pending_billing_owner_id = null, updated_at = now() where organisation_id = p_org and pending_billing_owner_id is not null;
  return was;
end $$;

-- First buyer: while nobody is named (or the named one has gone) and the Organisation holds no paid Plan, the Organisation Admin
-- who buys becomes the Billing Owner. Never from the implicit Organisation, never once a Plan is paid, never over a holder who is there.
create function organisation_billing_first_buyer(p_org uuid, p_person text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('organisation_billing:' || p_org::text));
  if not exists (select 1 from organisations o where o.id = p_org and not o.implicit and not o.paid_plan) then return false; end if;
  if organisation_billing_stored_holder(p_org) is not null then return false; end if;
  if not exists (select 1 from organisation_admins a where a.organisation_id = p_org and a.person_id = p_person) or organisation_blocked(p_org, p_person) then return false; end if;
  insert into organisation_billing (organisation_id, billing_owner_id) values (p_org, p_person)
    on conflict (organisation_id) do update set billing_owner_id = excluded.billing_owner_id, pending_billing_owner_id = null, updated_at = now();
  return true;
end $$;

-- A person who no longer holds a role (membership gone or a Guest now, stepped down as Admin without a role) stops being the Billing
-- Owner, and an offer to them lapses; the database writes one Organisation Log line ("default changed"). Otherwise a later role would
-- revive billing without their accepting. A person blocked in the Organisation stops being the holder at once, but an offer to them is
-- only suspended (it cannot be accepted while blocked); unblocking gives nothing back.
create function organisation_billing_person_left(p_org uuid, p_person text, p_blocked boolean) returns void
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
  if not p_blocked then
    update organisation_billing set pending_billing_owner_id = null, updated_at = now() where organisation_id = p_org and pending_billing_owner_id = p_person;
  end if;
end $$;

create function organisation_billing_membership_changed() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role in ('owner', 'admin', 'member') and (tg_op = 'DELETE' or new.role not in ('owner', 'admin', 'member')) then
    perform organisation_billing_person_left((select w.organisation_id from workspaces w where w.id = old.workspace_id), old.user_id, false);
  end if;
  return null;
end $$;
create trigger organisation_billing_membership_update after update of role on memberships for each row execute function organisation_billing_membership_changed();
create trigger organisation_billing_membership_delete after delete on memberships for each row execute function organisation_billing_membership_changed();

create function organisation_billing_admin_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform organisation_billing_person_left(old.organisation_id, old.person_id, false);
  return null;
end $$;
create trigger organisation_billing_admin_delete after delete on organisation_admins for each row execute function organisation_billing_admin_left();

create function organisation_billing_person_blocked() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform organisation_billing_person_left(new.organisation_id, new.person_id, true);
  return null;
end $$;
create trigger organisation_billing_block_insert after insert on organisation_blocks for each row execute function organisation_billing_person_blocked();

revoke all on function organisation_person_holds_role(uuid, text), organisation_billing_stored_holder(uuid), organisation_effective_billing_owner(uuid),
  organisation_billing_may_offer(uuid, text), organisation_billing_offer(uuid, text, text), organisation_billing_accept(uuid, text),
  organisation_billing_withdraw(uuid, text), organisation_billing_first_buyer(uuid, text), organisation_billing_person_left(uuid, text, boolean),
  organisation_billing_membership_changed(), organisation_billing_admin_left(), organisation_billing_person_blocked() from public, anon, authenticated;
grant execute on function organisation_person_holds_role(uuid, text), organisation_billing_stored_holder(uuid), organisation_effective_billing_owner(uuid),
  organisation_billing_may_offer(uuid, text), organisation_billing_offer(uuid, text, text), organisation_billing_accept(uuid, text),
  organisation_billing_withdraw(uuid, text), organisation_billing_first_buyer(uuid, text) to service_role;

-- Backfill (spec 0114a section 3): per Organisation that is not the implicit one, from the Billing Owners of its ordinary Workspaces
-- (not the demo, a Practice or a Showcase Workspace) who still hold a role in it. One person: that person. Several different people:
-- the Billing Owner of the Workspace the Plan is managed in (plan_managed_by) when that is one of them; otherwise nothing is stored and
-- the first Organisation Admin is effective. None: nothing stored. workspace_billing is only read. No demo rows are touched.
do $$
declare o record; holders text[]; managed text;
begin
  for o in select id, plan_managed_by from organisations where not implicit loop
    select coalesce(array_agg(distinct wb.billing_owner_id), '{}') into holders
    from workspace_billing wb join workspaces w on w.id = wb.workspace_id
    where w.organisation_id = o.id and wb.billing_owner_id is not null
      and w.id <> 'd3e00000-0000-4000-8000-000000000001' and w.practice_for is null and w.showcase_id is null
      and organisation_person_holds_role(o.id, wb.billing_owner_id);
    if cardinality(holders) = 1 then
      insert into organisation_billing (organisation_id, billing_owner_id) values (o.id, holders[1]) on conflict do nothing;
    elsif cardinality(holders) > 1 and o.plan_managed_by is not null then
      select wb.billing_owner_id into managed from workspace_billing wb
        where wb.workspace_id = o.plan_managed_by and wb.billing_owner_id = any (holders);
      if managed is not null then
        insert into organisation_billing (organisation_id, billing_owner_id) values (o.id, managed) on conflict do nothing;
      end if;
    end if;
  end loop;
end $$;
