-- The limits of an Organisation that is not paying (GLOSSARY: Organisation, Workspace Limit, Trial Workspace). On a hosted
-- Installation the default Workspace Limit is for those who do not pay: it never lowers what a plan grants. A paying
-- Organisation's Workspaces are also never warned about or deleted as unused. Self-hosted Installations are unchanged.

-- Whether the Organisation pays: Ziffr Cloud said it has a paid plan, or pushed a Size for it.
create function organisation_is_paying(p_organisation uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from organisations o where o.id = p_organisation and not o.implicit and o.paid_plan)
      or exists (select 1 from feature_access_organisations f join organisations o on o.id = f.organisation_id
                  where f.organisation_id = p_organisation and not o.implicit and f.size is not null)
$$;
revoke execute on function organisation_is_paying(uuid) from public, anon, authenticated;
grant execute on function organisation_is_paying(uuid) to service_role;

-- As before (20270501100000), except that on a hosted Installation the default is left out for a paid plan or a granted limit.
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

-- As before (20270515090000), and every Workspace of the Organisation settles when the plan starts or ends.
create or replace function organisation_paid_plan_set(p_organisation uuid, p_paid boolean) returns setof uuid
language plpgsql security definer set search_path = public as $$
declare v_was boolean; v_paid boolean; v_id uuid;
begin
  -- Workspaces, then the Organisation (as organisation_pool_set). FOR UPDATE waits for a Workspace being made in it, so
  -- the loop below sees it.
  perform 1 from workspaces where organisation_id = p_organisation order by id for update;
  select paid_plan into v_was from organisations where id = p_organisation for update;
  update organisations set paid_plan = coalesce(p_paid, paid_plan) where id = p_organisation and not implicit
    returning paid_plan into v_paid;
  -- The default limit comes and goes with the plan, so every Workspace settles when the flag changes.
  if v_paid is distinct from v_was then
    perform workspace_limit_settle(w.id) from workspaces w where w.organisation_id = p_organisation;
  end if;
  if v_paid is not true then return; end if;
  perform set_config('ziffr.paid_conversion', 'on', true);
  for v_id in
    update workspaces w set trial_ended_at = least(w.trial_ends_at, now()), trial_ends_at = null, trial_closed_at = null,
        trial_grace_days = null, trial_kept_at = now()
      where w.organisation_id = p_organisation and w.id <> 'd3e00000-0000-4000-8000-000000000001' and w.practice_for is null
        and w.trial_ends_at is not null and w.closed_because is null and w.deleting_at is null
        and not exists (select 1 from workspace_deletions d where d.workspace_id = w.id)
      returning w.id
  loop
    -- As keep_trial: keys and View Links get back the end dates they were made with.
    update access_keys set expires_on = requested_expires_on
      where workspace_id = v_id and revoked_at is null and requested_expires_on is not null and requested_expires_on > expires_on;
    update view_links set expires_at = requested_expires_at
      where workspace_id = v_id and revoked_at is null and requested_expires_at is not null and requested_expires_at > expires_at;
    perform workspace_limit_settle(v_id);
    return next v_id;
  end loop;
  perform set_config('ziffr.paid_conversion', '', true);
end $$;

-- As before (20270406300000), and a paying Organisation's Workspace is never unused.
create or replace function unused_workspace_candidates(p_days integer, p_limit integer) returns table (workspace_id uuid, step text)
language plpgsql security definer set search_path = public as $$
begin
  update workspaces set unused_warned_at = null where unused_warned_at is not null and unused_warned_at <= now() - make_interval(days => coalesce(unused_wait_days, 14) + 7);
  return query
    (select w.id, 'warn'::text from workspaces w
      where w.unused_warned_at is null and w.trial_ends_at is null and w.practice_for is null and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
        and w.closed_by_admin_at is null
        and w.last_used_at <= now() - make_interval(days => p_days)
        and not exists (select 1 from workspace_limits l where l.workspace_id = w.id) and not organisation_is_paying(w.organisation_id)
        and exists (select 1 from memberships m where m.workspace_id = w.id and m.role = 'owner')
      order by w.last_used_at limit p_limit)
    union all
    (select w.id, 'delete'::text from workspaces w where deletable_as_unused(w.id, p_days) order by w.unused_warned_at limit p_limit);
end $$;

create or replace function claim_unused_warning(p_workspace uuid, p_days integer, p_wait integer default 14) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  update workspaces w set unused_warned_at = now(), unused_wait_days = least(greatest(coalesce(p_wait, 14), 7), 90)
    where w.id = p_workspace and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and w.trial_ends_at is null and w.practice_for is null
      and w.closed_by_admin_at is null
      and w.unused_warned_at is null and w.last_used_at <= now() - make_interval(days => p_days)
      and not exists (select 1 from workspace_limits l where l.workspace_id = w.id) and not organisation_is_paying(w.organisation_id)
    returning w.id into v_id;
  return v_id is not null;
end $$;

create or replace function deletable_as_unused(p_workspace uuid, p_days integer) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from workspaces w
    where w.id = p_workspace and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
      and w.practice_for is null and w.closed_by_admin_at is null
      and w.trial_ends_at is null and w.unused_warned_at is not null
      and w.unused_warned_at <= now() - make_interval(days => coalesce(w.unused_wait_days, 14))
      and w.unused_warned_at > now() - make_interval(days => coalesce(w.unused_wait_days, 14) + 7)
      and w.last_used_at <= w.unused_warned_at - make_interval(days => p_days)
      and not exists (select 1 from workspace_limits l where l.workspace_id = w.id) and not organisation_is_paying(w.organisation_id)
      and exists (
        select 1 from deliveries d
        where d.workspace_id = w.id and d.kind = 'notice' and d.connector = 'email' and d.mail_state = 'sent'
          and d.subject = 'Your Ziffr Workspace will be deleted' and d.created_at >= w.unused_warned_at
      )
  )
$$;
