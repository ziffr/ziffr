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
