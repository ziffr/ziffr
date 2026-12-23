-- Hold what goes out (GLOSSARY: Held Sending; spec 0136, ticket #3662). A held Workspace sends nothing to anyone but its
-- testers. Its Metrics do not count toward the Organisation's pool, up to the size of the pool. Columns only: no new table,
-- no new way from a membership to a Workspace.
alter table workspaces
  add column hold_sending boolean not null default false,
  add column hold_testers text[] not null default '{}' check (cardinality(hold_testers) <= 100);

-- A made-up value, filled in by an Owner of a held Workspace and removable again.
alter table observations add column made_up boolean not null default false;
create index observations_made_up on observations (workspace_id, metric_id) where made_up;

-- A held Workspace draws from no pool.
create or replace function metric_pool_org(p_workspace uuid) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v uuid;
begin
  select w.organisation_id into v from workspaces w join organisation_pools p on p.organisation_id = w.organisation_id
  where w.id = p_workspace and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and w.trial_ends_at is null and w.practice_for is null and not w.hold_sending;
  return v;
end $$;

create or replace function organisation_pool_count(p_org uuid) returns int
language plpgsql volatile security definer set search_path = public as $$
declare v int;
begin
  select count(*)::int into v from metrics m join workspaces w on w.id = m.workspace_id
  where w.organisation_id = p_org and m.archived_at is null and m.hierarchy_item_id is null
    and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and w.trial_ends_at is null and w.practice_for is null and not w.hold_sending;
  return v;
end $$;

drop trigger workspaces_pool_recount on workspaces;
create trigger workspaces_pool_recount after update of trial_ends_at, practice_for, hold_sending on workspaces
  for each row when (old.trial_ends_at is distinct from new.trial_ends_at or old.practice_for is distinct from new.practice_for
    or old.hold_sending is distinct from new.hold_sending)
  execute function workspaces_pool_recount();

-- A held Workspace of an Organisation with a pool may hold as many Metrics as the pool allows, counted on its own.
-- Otherwise as before (20270501100000_metric_limit_grants.sql).
create or replace function workspace_limit_of(p_workspace uuid) returns table (metrics integer, label text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ordinary boolean; v_g int; v_gl text;
  v_has boolean; v_set_by text; v_h int; v_hl text; v_found boolean := false;
begin
  return query select p.metrics, null::text from workspaces w join organisation_pools p on p.organisation_id = w.organisation_id
    where w.id = p_workspace and w.hold_sending and w.trial_ends_at is null and w.practice_for is null;
  if found then return; end if;
  if metric_pool_org(p_workspace) is not null then return; end if;
  select (w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and w.trial_ends_at is null and w.practice_for is null),
         o.workspace_metrics_limit, o.workspace_metrics_label
    into v_ordinary, v_g, v_gl
    from workspaces w join organisations o on o.id = w.organisation_id where w.id = p_workspace;
  if not coalesce(v_ordinary, false) then v_g := null; v_gl := null; end if;
  select true, l.set_by, l.metrics, l.label into v_has, v_set_by, v_h, v_hl from workspace_limits l where l.workspace_id = p_workspace;
  if v_has then
    v_found := true;
    if v_set_by = 'cloud' and v_g is not null then
      return query select v_g, v_gl; return;
    end if;
  elsif coalesce(v_ordinary, false) then
    select true, d.metrics, d.label into v_found, v_h, v_hl from installation_limit_default d;
    v_found := coalesce(v_found, false);
  end if;
  if v_g is not null and (v_h is null or v_g < v_h) then
    return query select v_g, v_gl;
  elsif v_found then
    return query select v_h, v_hl;
  end if;
end $$;

-- A Workspace whose hold changes follows a different limit: its grace starts or ends at once.
create function workspaces_hold_settle() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform workspace_limit_settle(new.id);
  return null;
end $$;
revoke execute on function workspaces_hold_settle() from public, anon, authenticated;
create trigger workspaces_z_hold_settle after update of hold_sending on workspaces
  for each row when (old.hold_sending is distinct from new.hold_sending)
  execute function workspaces_hold_settle();
