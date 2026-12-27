-- Held Sending (spec 0136, ticket #3662; GLOSSARY: Held Sending). Add-only.
-- 20271213090000 rebuilt workspace_limit_of from an older version and lost the rule of 20270516090000_free_limits.sql: on the
-- hosted Installation a paid plan that names no number must not fall back to the default Metric limit. Both rules together.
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
  elsif coalesce(v_ordinary, false) and not (installation_hosted() and (v_g is not null or exists (
      select 1 from workspaces p join organisations o on o.id = p.organisation_id where p.id = p_workspace and o.paid_plan))) then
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
