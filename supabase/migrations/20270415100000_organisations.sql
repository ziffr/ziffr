-- Organisations (spec 0086 step 1, ticket #1960; GLOSSARY: Organisation, Organisation Admin): the foundation, invisible.
-- Every Workspace belongs to exactly one Organisation, fixed for its life. An Organisation is a roster and a rule-setter,
-- never a reader: it has no Metric, value, note, dashboard or Thread, and being one of its Admins makes nobody a member of
-- a Workspace. Nothing in the app reads these tables yet and no behaviour changes.
--
-- `workspaces.organisation_id` is required, but filled by a BEFORE INSERT trigger when an insert does not name one (an
-- Organisation made on the spot), so every existing insert (core, test helpers, seeds, demo and trial functions) works as it did.
--   organisations.implicit     the Organisation of everything no person pays for (the demo, a Workspace without an Owner,
--                              a self-hosted Installation's own): it has no Admins in the table; the Installation's operator
--                              is its Admin by being the operator, so nothing is stored for it and it is never removed
--   organisation_admins        who administers it; the first is the creator (the first Owner of its first Workspace)
--
-- Two modes (spec 0086 decision 11). A SELF-HOSTED Installation, the default, has ONE implicit Organisation for everything:
-- every Workspace, existing and new, goes into it, nobody is made an Organisation Admin by creating a Workspace, and the
-- operator (an Installation Admin) is its Admin by derivation in the core. Only a HOSTED Installation, one whose
-- installation_settings holds ZIFFR_HOSTED = 'true' (set by Ziffr Cloud before this migration runs), groups Workspaces
-- per Billing Owner / creator, makes an Organisation on the spot per creator and makes the creator its first Admin. A Workspace
-- never moves between Organisations, so the mode is read once for the backfill and for each new Workspace.
-- Both tables: service role only (nothing is granted to anon or authenticated), so no member can read them by any route
-- but the core.

create table organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  implicit boolean not null default false,
  -- Set only on an Organisation made on the spot for one Workspace, and cleared when that Workspace gets its first Owner: the
  -- one moment someone becomes an Admin without being chosen by an Admin. No foreign key (the Workspace row does not exist yet).
  created_for_workspace_id uuid,
  created_at timestamptz not null default now()
);
alter table organisations enable row level security;
revoke all on table organisations from public, anon, authenticated;

create table organisation_admins (
  organisation_id uuid not null references organisations(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (organisation_id, person_id)
);
create index on organisation_admins (person_id);
alter table organisation_admins enable row level security;
revoke all on table organisation_admins from public, anon, authenticated;

-- Erasing a person removes their rows here. The rule "the last Admin of an Organisation that still has Workspaces cannot be
-- deleted" belongs to the deletion flow (spec 0086 step 6, spec 0071) and is not enforced by this step.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_admins', 'person_id', 'erased', 'row');

-- The tables have no workspace_id, so the demo's lists do not ask for them; they are listed closed all the same, so the
-- classification is complete and a visitor to the interactive demo (spec 0051) can never write them.
insert into demo_closed_tables (table_name, reason) values
  ('organisations', 'An Organisation holds the roster above Workspaces; the demo has one implicit Organisation nobody changes (spec 0086).'),
  ('organisation_admins', 'Who administers an Organisation; nobody becomes one in the demo (spec 0086).')
on conflict (table_name) do nothing;

alter table workspaces add column organisation_id uuid references organisations(id);

-- Whether this Installation is told it is hosted: a ZIFFR_HOSTED setting of true/1/yes in installation_settings. The database
-- cannot see the server's environment (ZIFFR_CLOUD_KEY), so the mode is a stored setting; absent means self-hosted.
create function installation_hosted() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select lower(btrim(value)) in ('true', '1', 'yes') from installation_settings where name = 'ZIFFR_HOSTED'), false)
$$;
revoke execute on function installation_hosted() from public, anon, authenticated;

-- Whether something only Ziffr Cloud writes is already here (a Trial Limit or a Workspace Limit with set_by 'cloud': a self-hosted
-- Installation never writes either) while ZIFFR_HOSTED is not set. Workspaces never move between Organisations, so migrating such
-- an Installation would silently put every customer Workspace into the one implicit Organisation for good: the backfill refuses.
-- workspace_billing.billing_owner_id is no such trace: the first Owner of any Workspace becomes its Billing Owner, self-hosted too.
create function hosted_trace_without_flag() returns boolean
language sql stable security definer set search_path = public as $$
  select not installation_hosted() and (
    exists (select 1 from installation_settings where set_by = 'cloud')
    or exists (select 1 from workspace_limits where set_by = 'cloud'))
$$;
revoke execute on function hosted_trace_without_flag() from public, anon, authenticated;

-- Backfill. Self-hosted (default): every Workspace goes to the one implicit Organisation. Hosted (decision "Migration" of the spec): one Organisation per Billing Owner holding all their Workspaces; a Workspace
-- with no recorded Billing Owner goes to its earliest Owner; the demo and a Workspace without any Owner go to the one
-- implicit Organisation. The person becomes its first Admin. People are never mass-created: only who pays or owns gets one.
do $$
begin
  if hosted_trace_without_flag() then
    raise exception 'This looks like a hosted Installation but ZIFFR_HOSTED is not set; write it first (spec 0086)';
  end if;
  perform set_config('ziffr.demo_seed', 'on', true);

  create temp table _ws_person on commit drop as
  select w.id as ws,
    case when w.id = 'd3e00000-0000-4000-8000-000000000001' or not installation_hosted() then null else coalesce(
      b.billing_owner_id,
      (select m.user_id from memberships m where m.workspace_id = w.id and m.role = 'owner' order by m.created_at, m.user_id limit 1)
    ) end as person
  from workspaces w left join workspace_billing b on b.workspace_id = w.id;

  create temp table _org on commit drop as
  select p.person, gen_random_uuid() as id from (select distinct person from _ws_person where person is not null) p;

  insert into organisations (id, name)
  select o.id, coalesce(nullif(btrim(pr.name), ''), 'Organisation') from _org o join profiles pr on pr.id = o.person;
  insert into organisation_admins (organisation_id, person_id) select id, person from _org;
  update workspaces w set organisation_id = o.id from _ws_person p join _org o on o.person = p.person where w.id = p.ws;

  if exists (select 1 from workspaces where organisation_id is null) then
    declare implicit_id uuid := gen_random_uuid();
    begin
      insert into organisations (id, name, implicit) values (implicit_id, 'Installation', true);
      update workspaces set organisation_id = implicit_id where organisation_id is null;
    end;
  end if;

  perform set_config('ziffr.demo_seed', 'off', true);
end $$;

-- Once an Installation is hosted and has per-payer Organisations, ZIFFR_HOSTED stays: it cannot be deleted or changed away from a
-- hosted value (modelled on trial_limits_of_cloud_only). The first insert is free, and so is a change while only the implicit
-- Organisation exists. A default and a product boundary, not a lock against competing offers.
create function hosted_flag_stays() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.name = 'ZIFFR_HOSTED' and lower(btrim(old.value)) in ('true', '1', 'yes')
    and (tg_op = 'DELETE' or new.name is distinct from old.name or lower(btrim(new.value)) not in ('true', '1', 'yes'))
    and exists (select 1 from organisations where not implicit) then
    raise exception 'ZIFFR_HOSTED cannot be removed or switched off while this Installation has Organisations of its own';
  end if;
  return coalesce(new, old);
end $$;
revoke execute on function hosted_flag_stays() from public, anon, authenticated;
create trigger hosted_flag_stays before update or delete on installation_settings
  for each row execute function hosted_flag_stays();

alter table workspaces alter column organisation_id set not null;
create index on workspaces (organisation_id);

-- A Workspace that is inserted without an Organisation joins the implicit one (self-hosted, and always the demo Workspace), or
-- on a hosted Installation gets one made on the spot (named after the Workspace until it is renamed). An insert that names an
-- Organisation keeps it.
create function workspace_organisation_default() returns trigger
language plpgsql security definer set search_path = public as $$
declare found_id uuid;
begin
  if new.organisation_id is not null then return new; end if;
  if new.id = 'd3e00000-0000-4000-8000-000000000001' or not installation_hosted() then
    select id into found_id from organisations where implicit order by created_at, id limit 1;
    if found_id is null then
      insert into organisations (name, implicit) values ('Installation', true) returning id into found_id;
    end if;
  else
    insert into organisations (name, created_for_workspace_id)
      values (coalesce(nullif(btrim(new.name), ''), 'Organisation'), new.id) returning id into found_id;
  end if;
  new.organisation_id := found_id;
  return new;
end $$;
revoke execute on function workspace_organisation_default() from public, anon, authenticated;
create trigger workspace_organisation_default before insert on workspaces
  for each row execute function workspace_organisation_default();

-- The link is fixed: a Workspace is never moved between Organisations.
create function workspace_organisation_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.organisation_id is distinct from old.organisation_id then
    raise exception 'A Workspace never moves to another Organisation.' using errcode = 'ZF0O1';
  end if;
  return new;
end $$;
create trigger workspace_organisation_fixed before update of organisation_id on workspaces
  for each row execute function workspace_organisation_fixed();

-- An Organisation made on the spot goes with its last Workspace (it is made lazily, so it is not kept empty); the implicit
-- one stays.
create function workspace_organisation_emptied() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from organisations o where o.id = old.organisation_id and not o.implicit
    and not exists (select 1 from workspaces w where w.organisation_id = o.id);
  return null;
end $$;
revoke execute on function workspace_organisation_emptied() from public, anon, authenticated;
create trigger workspace_organisation_emptied after delete on workspaces
  for each row execute function workspace_organisation_emptied();

-- Hosted only: the first Owner of a Workspace whose Organisation was made on the spot for it is the creator, and that Organisation's first
-- Admin. Nobody else ever becomes an Admin here: not a later Owner, not a new Owner of a backfilled Organisation, and not
-- anyone when an Organisation has dropped to no Admins (an erased account, a Workspace handed on): those need a person who is
-- already an Admin. The marker is consumed by the first Owner, so it cannot fire twice.
create function organisation_first_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare org uuid;
begin
  if new.role = 'owner' and installation_hosted() then
    update organisations o set created_for_workspace_id = null
      where o.created_for_workspace_id = new.workspace_id and not o.implicit
      returning o.id into org;
    if org is not null and not exists (select 1 from organisation_admins a where a.organisation_id = org) then
      insert into organisation_admins (organisation_id, person_id) values (org, new.user_id) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
revoke execute on function organisation_first_admin() from public, anon, authenticated;
create trigger organisation_first_admin after insert on memberships
  for each row execute function organisation_first_admin();

-- An Admin leaves, unless they are the last: the Organisation row is locked first, so two Admins leaving at once cannot
-- both succeed. Answers 'left', 'not_admin' or 'last'.
create function organisation_admin_leave(p_organisation uuid, p_person text) returns text
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  perform 1 from organisations where id = p_organisation for update;
  if not exists (select 1 from organisation_admins where organisation_id = p_organisation and person_id = p_person) then return 'not_admin'; end if;
  select count(*) into n from organisation_admins where organisation_id = p_organisation;
  if n <= 1 then return 'last'; end if;
  delete from organisation_admins where organisation_id = p_organisation and person_id = p_person;
  return 'left';
end $$;
revoke all on function organisation_admin_leave(uuid, text) from public, anon, authenticated;
grant execute on function organisation_admin_leave(uuid, text) to service_role;
