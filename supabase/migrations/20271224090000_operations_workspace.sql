-- The Operations Workspace (GLOSSARY: Operations Workspace): an Installation Admin's own Workspace "Your Ziffr", made by
-- "Set up Ziffr operations". It takes no place of the Workspace Allowance or of the person's one Workspace on the default
-- limit, and the Metrics the set-up made there (the Installation's figures) count towards no Workspace Limit and no pool.
-- Every other Metric in it counts as usual. Only the server's set-up writes the mark: no policy lets a client write
-- workspaces or metrics, and nothing is derived from the name.
alter table workspaces add column if not exists operations_workspace boolean not null default false;

-- Whether a Metric counts towards limits, pools and prices: all but the set-up's own in the Operations Workspace.
create function metric_counts(p_workspace uuid, p_installation_figures boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select not (coalesce(p_installation_figures, false)
    and exists (select 1 from workspaces w where w.id = p_workspace and w.operations_workspace))
$$;
revoke execute on function metric_counts(uuid, boolean) from public, anon, authenticated;
grant execute on function metric_counts(uuid, boolean) to service_role;

create or replace function organisation_workspace_count(p_org uuid) returns int
language sql volatile security definer set search_path = public as $$
  select count(*)::int from workspaces w
  where w.organisation_id = p_org and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and w.trial_ends_at is null and w.practice_for is null and w.closed_because is null and not w.operations_workspace
$$;

create or replace function workspaces_within_allowance() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_allowance int;
begin
  if tg_op = 'UPDATE' and current_setting('ziffr.paid_conversion', true) = 'on' then return null; end if;
  if new.id = 'd3e00000-0000-4000-8000-000000000001' or new.trial_ends_at is not null or new.practice_for is not null
     or new.closed_because is not null or new.operations_workspace then
    return null;
  end if;
  if tg_op = 'UPDATE' and ((old.trial_ends_at is null and old.practice_for is null) or old.closed_because is not null) then return null; end if;
  select workspace_allowance into v_allowance from organisations where id = new.organisation_id;
  if v_allowance is null then return null; end if;
  perform 1 from organisations where id = new.organisation_id for no key update;
  if organisation_workspace_count(new.organisation_id) > v_allowance then
    raise exception 'workspace_allowance' using errcode = 'ZF449';
  end if;
  return null;
end $$;

create or replace function owns_default_workspace(p_person text) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from memberships m join workspaces w on w.id = m.workspace_id
    where m.user_id = p_person and m.role = 'owner' and w.trial_ends_at is null and w.practice_for is null
      and not w.operations_workspace
      and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
      and not exists (select 1 from workspace_limits l where l.workspace_id = w.id)
  )
$$;

create or replace function workspace_metric_count(p_workspace uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from metrics where workspace_id = p_workspace and archived_at is null and hierarchy_item_id is null
    and metric_counts(workspace_id, installation_figures)
$$;

create or replace function organisation_pool_count(p_org uuid) returns int
language plpgsql volatile security definer set search_path = public as $$
declare v int;
begin
  select count(*)::int into v from metrics m join workspaces w on w.id = m.workspace_id
  where w.organisation_id = p_org and m.archived_at is null and m.hierarchy_item_id is null
    and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and w.trial_ends_at is null and w.practice_for is null and not w.hold_sending
    and not (w.operations_workspace and m.installation_figures);
  return v;
end $$;

-- As before (20261226100000_keep_days.sql), and a Metric that does not count is never refused.
create or replace function metrics_within_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_limit int;
  v_since timestamptz;
  v_last timestamptz;
  v_count int;
  v_rule text;
begin
  if tg_op = 'UPDATE' and not (old.archived_at is not null and new.archived_at is null)
    and new.workspace_id is not distinct from old.workspace_id then return new; end if;
  if new.archived_at is not null then return new; end if;
  if not metric_counts(new.workspace_id, new.installation_figures) then return new; end if;
  select over_limit_since, last_grace_started_at into v_since, v_last from workspaces where id = new.workspace_id for update;
  select metrics into v_limit from workspace_limit_of(new.workspace_id);
  if v_limit is null then return new; end if;
  v_count := workspace_metric_count(new.workspace_id);
  v_rule := workspace_limit_rule(v_count, v_limit, v_since, now(), v_last, workspace_grace_days(), workspace_grace_every_days());
  if v_rule = 'refuse' then
    raise exception using errcode = 'ZF441', message = 'workspace_limit', detail = v_count::text || '/' || v_limit::text;
  end if;
  if v_rule = 'over' and v_since is null then
    if v_last is not null and now() < v_last + make_interval(days => workspace_grace_days()) then
      update workspaces set over_limit_since = v_last where id = new.workspace_id;
    else
      update workspaces set over_limit_since = now(), last_grace_started_at = now() where id = new.workspace_id;
    end if;
  end if;
  return new;
end $$;

-- As before (20270417100000_organisation_pool.sql), and only a Metric that counts takes or frees a place in the pool.
create or replace function metrics_within_pool() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_new uuid;
  v_old uuid;
  v_metrics int;
  v_used int;
begin
  if tg_op = 'UPDATE' and not (old.archived_at is not null and new.archived_at is null)
    and new.workspace_id is not distinct from old.workspace_id then return new; end if;
  if new.archived_at is not null then return new; end if;
  if not metric_counts(new.workspace_id, new.installation_figures) then return new; end if;
  v_new := metric_pool_org(new.workspace_id);
  if v_new is null then return new; end if;
  -- Moved between two Workspaces of one pool: it counted already and still does.
  if tg_op = 'UPDATE' and old.archived_at is null and metric_counts(old.workspace_id, old.installation_figures) then
    v_old := metric_pool_org(old.workspace_id);
    if v_old = v_new then return new; end if;
  end if;
  -- Lock order as in 20270417100000: Workspace row, then the Organisation row, then the pool row.
  perform 1 from organisations where id = v_new for share;
  select metrics, used into v_metrics, v_used from organisation_pools where organisation_id = v_new for update;
  if v_used + 1 > v_metrics then
    raise exception using errcode = 'ZF447', message = 'organisation_pool', detail = v_used::text || '/' || v_metrics::text;
  end if;
  update organisation_pools set used = used + 1 where organisation_id = v_new;
  return new;
end $$;

create or replace function metrics_pool_release() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_old uuid;
  v_new uuid;
begin
  if old.archived_at is not null or not metric_counts(old.workspace_id, old.installation_figures) then return null; end if;
  v_old := metric_pool_org(old.workspace_id);
  if v_old is null then return null; end if;
  if tg_op = 'UPDATE' and new.archived_at is null and metric_counts(new.workspace_id, new.installation_figures) then
    v_new := metric_pool_org(new.workspace_id);
    if v_new = v_old then return null; end if;
  end if;
  update organisation_pools set used = greatest(used - 1, 0) where organisation_id = v_old;
  return null;
end $$;

-- The Metrics of a deleted Workspace go after its row, when the mark cannot be read: so what counted is taken out here.
create or replace function workspaces_pool_release() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid := metric_pool_org(old.id);
begin
  if v_org is not null then
    update organisation_pools set used = greatest(used - (select count(*)::int from metrics
      where workspace_id = old.id and archived_at is null and hierarchy_item_id is null
        and not (old.operations_workspace and installation_figures)), 0)
    where organisation_id = v_org;
  end if;
  return old;
end $$;

-- The exemption ends when a Workspace has no Owner who is an Installation Admin: added here, or named by the server's
-- settings (the core passes those addresses; the database cannot see them). The Workspace and its Metrics stay, they
-- count again, and only new ones are refused. The pool is counted again by the trigger below, in this transaction.
create function end_operations_exemptions(p_server_admins text[]) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  update workspaces w set operations_workspace = false where w.operations_workspace and not exists (
    select 1 from memberships m join profiles p on p.id = m.user_id where m.workspace_id = w.id and m.role = 'owner'
      and (exists (select 1 from installation_admins a where a.person_id = m.user_id)
        or (p.auth_user_id is not null and lower(p.email) = any (coalesce(p_server_admins, '{}')))));
  get diagnostics v = row_count;
  return v;
end $$;
revoke execute on function end_operations_exemptions(text[]) from public, anon, authenticated;
grant execute on function end_operations_exemptions(text[]) to service_role;

drop trigger workspaces_pool_recount on workspaces;
create trigger workspaces_pool_recount after update of trial_ends_at, practice_for, hold_sending, operations_workspace on workspaces
  for each row when (old.trial_ends_at is distinct from new.trial_ends_at or old.practice_for is distinct from new.practice_for
    or old.hold_sending is distinct from new.hold_sending or old.operations_workspace is distinct from new.operations_workspace)
  execute function workspaces_pool_recount();

-- A Metric that loses (or gains) the mark starts (or stops) counting: the pool is counted again.
create function metrics_figures_recount() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_org uuid := metric_pool_org(new.workspace_id);
begin
  if v_org is null then return null; end if;
  perform 1 from organisations where id = v_org for share;
  perform 1 from organisation_pools where organisation_id = v_org for update;
  update organisation_pools set used = organisation_pool_count(v_org) where organisation_id = v_org;
  return null;
end $$;
create trigger metrics_figures_recount after update of installation_figures on metrics
  for each row when (old.installation_figures is distinct from new.installation_figures)
  execute function metrics_figures_recount();

-- One operations set-up at a time in the whole Installation, so two presses cannot make two Workspaces.
create table operations_set_up_claim (
  one boolean primary key default true check (one),
  claimed_at timestamptz not null default now()
);
alter table operations_set_up_claim enable row level security;
revoke all on operations_set_up_claim from anon, authenticated;
grant select, insert, delete on operations_set_up_claim to service_role;
