-- Metric limits through the resolver (spec 0087 ticket 1b, D9; GLOSSARY: Workspace Limit, Metric Pool, Organisation, Size).
-- The numbers the Metric triggers read are the stored copy of the resolved Feature Access keys `workspace_metrics` (per Organisation,
-- applied to each of its Workspaces) and `metric_pool`. The core rewrites them on a Cloud push and before a Metric is made or brought
-- back; null is no limit, which is what every Organisation has until spec 0087 ticket 8, so nothing here refuses anything yet.
-- No new table (nothing with workspace_id, no new route between memberships and workspaces): two columns on organisations and one on
-- organisation_pools. A pushed -1 means no limit; the core turns it into null before it is stored, so no check here sees a -1.
alter table organisations
  add column workspace_metrics_limit integer check (workspace_metrics_limit is null or workspace_metrics_limit between 0 and 1000000),
  add column workspace_metrics_label text check (workspace_metrics_label is null or char_length(workspace_metrics_label) between 1 and 30);
-- Whether the pool is a copy of what the resolver gave (true) or what the pool route set directly (false). A grant that goes away
-- takes only a pool that came from it.
alter table organisation_pools add column granted boolean not null default false;

-- A Workspace's limit in effect. Before: its own row, else the Installation's default, none in a pool. Now also the Organisation's
-- granted limit: it REPLACES a limit Ziffr Cloud set on the Workspace (set_by cloud) and may be LOWERED, never exceeded, by a limit
-- set by hand (an Installation Admin's row, or the Installation's default). The demo, Trial and Practice Workspaces get no grant.
create or replace function workspace_limit_of(p_workspace uuid) returns table (metrics integer, label text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_ordinary boolean; v_g int; v_gl text;
  v_has boolean; v_set_by text; v_h int; v_hl text; v_found boolean := false;
begin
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
    -- A hand-set or default "no limit" is still a row (null, label), as before.
    return query select v_h, v_hl;
  end if;
end $$;

-- Stores the Organisation's granted Workspace Limit (null: none) and settles every Workspace of it (a limit below the count starts the
-- grace, one above it ends it). Lock order as organisation_pool_set: the Organisation's Workspaces, then the Organisation row.
create function organisation_workspace_metrics_set(p_organisation uuid, p_metrics int, p_label text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from workspaces where organisation_id = p_organisation order by id for update;
  update organisations set workspace_metrics_limit = p_metrics, workspace_metrics_label = case when p_metrics is null then null else p_label end
    where id = p_organisation;
  perform workspace_limit_settle(w.id) from workspaces w where w.organisation_id = p_organisation;
end $$;

-- Sets the Organisation's pool from the resolver (p_granted true) or from the pool route (false), or takes it away (p_metrics null):
-- from the resolver only a pool that came from a grant, from the route any. The Workspaces that followed the pool go back to their own
-- limit and settle.
create function organisation_pool_apply(p_organisation uuid, p_metrics int, p_granted boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_metrics is not null then
    perform organisation_pool_set(p_organisation, p_metrics);
    update organisation_pools set granted = p_granted where organisation_id = p_organisation;
    return;
  end if;
  perform 1 from workspaces where organisation_id = p_organisation order by id for update;
  perform 1 from organisations where id = p_organisation for update;
  delete from organisation_pools where organisation_id = p_organisation and (granted or not p_granted);
  perform workspace_limit_settle(w.id) from workspaces w where w.organisation_id = p_organisation;
end $$;

revoke execute on function organisation_workspace_metrics_set(uuid, int, text), organisation_pool_apply(uuid, int, boolean) from public, anon, authenticated;
grant execute on function organisation_workspace_metrics_set(uuid, int, text), organisation_pool_apply(uuid, int, boolean) to service_role;
