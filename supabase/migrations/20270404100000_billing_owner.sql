-- The Billing Owner of a Workspace (spec 0081, ticket #1886; GLOSSARY: Billing Owner, Feature Access): the one Owner whose
-- account pays for the Workspace's Feature Access. It is recorded, never worked out from role order: making someone an Owner
-- (transfer of ownership, a role change) must not make their Size pay for a Workspace they did not agree to pay for.
-- Own table, service role only (nothing is granted to anon or authenticated), so no member can read it by any route but the core.
--   billing_owner_id          the person who pays; emptied when they are erased
--   pending_billing_owner_id  an Owner the Billing Owner offered billing to; cleared when they accept, decline or it is cancelled
create table workspace_billing (
  workspace_id uuid primary key references workspaces(id) on delete cascade,
  billing_owner_id text references profiles(id) on delete set null,
  pending_billing_owner_id text references profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table workspace_billing enable row level security;
revoke all on table workspace_billing from public, anon, authenticated;
select attach_demo_guard('workspace_billing');

-- The person is an id that is a person id: erasing empties it (the Workspace then has no Billing Owner until an Owner offers it).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('workspace_billing', 'billing_owner_id', 'erased', 'value'),
  ('workspace_billing', 'pending_billing_owner_id', 'erased', 'value');

insert into demo_closed_tables (table_name, reason) values
  ('workspace_billing', 'Nobody pays for the demo; billing is never changed there (spec 0081).')
on conflict (table_name) do nothing;

-- A Workspace's first Owner is its creator and the first Billing Owner. Only an insert of the first Owner does it: a later
-- Owner, however they became one, never takes billing (a conflict does nothing, also when the row's Billing Owner is empty).
create function workspace_billing_first_owner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'owner' then
    insert into workspace_billing (workspace_id, billing_owner_id) values (new.workspace_id, new.user_id)
    on conflict (workspace_id) do nothing;
  end if;
  return new;
end $$;
revoke execute on function workspace_billing_first_owner() from public, anon, authenticated;
create trigger workspace_billing_first_owner after insert on memberships
  for each row execute function workspace_billing_first_owner();

-- When a person stops being an Owner (demoted, handed over, removed, or the membership deleted) they stop being the Billing
-- Owner, and an offer made to them lapses (they could no longer accept it). Otherwise a later promotion back to Owner would
-- revive billing without their accepting. A transfer of ownership inserts the new Owner in the same transaction; that insert
-- finds the row and does nothing, so after this clear the new Owner has to accept billing.
create function workspace_billing_owner_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner') then
    update workspace_billing set
      billing_owner_id = case when billing_owner_id = old.user_id then null else billing_owner_id end,
      pending_billing_owner_id = case when pending_billing_owner_id = old.user_id then null else pending_billing_owner_id end,
      updated_at = now()
    where workspace_id = old.workspace_id and (billing_owner_id = old.user_id or pending_billing_owner_id = old.user_id);
  end if;
  return null;
end $$;
revoke execute on function workspace_billing_owner_left() from public, anon, authenticated;
create trigger workspace_billing_owner_left_update after update of role on memberships
  for each row execute function workspace_billing_owner_left();
create trigger workspace_billing_owner_left_delete after delete on memberships
  for each row execute function workspace_billing_owner_left();

-- An offer writes only the pending person, and only while the Billing Owner is still the one the caller read, so an accept
-- that landed in between is not undone. True when it wrote.
create function workspace_billing_offer(p_workspace uuid, p_expected text, p_pending text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into workspace_billing (workspace_id, billing_owner_id, pending_billing_owner_id) values (p_workspace, p_expected, p_pending)
  on conflict (workspace_id) do update set pending_billing_owner_id = excluded.pending_billing_owner_id, updated_at = now()
  where workspace_billing.billing_owner_id is not distinct from p_expected;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function workspace_billing_offer(uuid, text, text) from public, anon, authenticated;
grant execute on function workspace_billing_offer(uuid, text, text) to service_role;

-- Backfill: what the gate did until now, the earliest Owner (by joining, then id), so nothing changes for a Workspace that exists.
do $$
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  insert into workspace_billing (workspace_id, billing_owner_id)
  select distinct on (m.workspace_id) m.workspace_id, m.user_id
  from memberships m where m.role = 'owner'
  order by m.workspace_id, m.created_at, m.user_id
  on conflict (workspace_id) do nothing;
  perform set_config('ziffr.demo_seed', 'off', true);
end $$;
