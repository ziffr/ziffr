-- Filters for the Installation panel's Users and Workspaces lists (spec 0084 ticket B6). New overloads of the two list
-- functions of 20270210090000: the same rows and the same rules (the demo and Practice Workspaces never listed, a name only
-- from a row that is no sealed Contact's), plus a list of named filters that narrow the list together. A filter is
-- compared against a fixed word, never built into a pattern. Users: 'blocked', 'never_signed_in', 'admins' (the
-- installation_admins table plus the addresses the server names). Workspaces: 'trial' (a trial still running),
-- 'trial_ending' (a running trial that ends within 7 days). p_workspace_id, when given, narrows the Workspaces list to that one row. Unknown words narrow nothing.
create or replace function installation_users(p_search text, p_filters text[], p_admin_emails text[], p_limit int, p_offset int) returns table (
  user_id uuid, person_id text, name text, email text, signed_up_at timestamptz, last_sign_in_at timestamptz, blocked boolean, workspaces int, total bigint
) language sql stable security definer set search_path = public as $$
  with found as (
    select u.id as user_id, p.id as person_id, case when p.contact_workspace is null then p.name end as name, u.email::text as email,
      u.created_at as signed_up_at, u.last_sign_in_at, coalesce(u.banned_until > now(), false) as blocked,
      (p.id is not null and exists (select 1 from installation_admins a where a.person_id = p.id))
        or lower(coalesce(u.email::text, '')) = any (coalesce(p_admin_emails, '{}'::text[])) as is_admin
    from auth.users u
    left join profiles p on p.auth_user_id = u.id
    where u.deleted_at is null and not coalesce(u.is_anonymous, false)
  )
  select f.user_id, f.person_id, f.name, f.email, f.signed_up_at, f.last_sign_in_at, f.blocked,
    (select count(*)::int from memberships m join workspaces w on w.id = m.workspace_id
       where m.user_id = f.person_id and w.practice_for is null and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid),
    count(*) over ()
  from found f
  where (coalesce(p_search, '') = ''
      or position(lower(p_search) in lower(coalesce(f.email, ''))) > 0
      or position(lower(p_search) in lower(coalesce(f.name, ''))) > 0)
    and (not ('blocked' = any (coalesce(p_filters, '{}'::text[]))) or f.blocked)
    and (not ('never_signed_in' = any (coalesce(p_filters, '{}'::text[]))) or f.last_sign_in_at is null)
    and (not ('admins' = any (coalesce(p_filters, '{}'::text[]))) or f.is_admin)
  order by f.signed_up_at desc nulls last, f.user_id
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
$$;

create or replace function installation_workspaces(p_search text, p_filters text[], p_limit int, p_offset int, p_workspace_id uuid) returns table (
  workspace_id uuid, name text, created_at timestamptz, last_used_at timestamptz, trial_ends_at timestamptz, trial_closed_at timestamptz,
  trial_grace_days int, closed_because text, deleting_at timestamptz, over_limit_since timestamptz, people int, metrics int, dashboards int,
  limit_metrics int, label text, own boolean, set_by text, set_by_person text, set_at timestamptz, total bigint
) language sql stable security definer set search_path = public as $$
  with found as (
    select w.* from workspaces w
    where w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and w.practice_for is null
      and (p_workspace_id is null or w.id = p_workspace_id)
      and (coalesce(p_search, '') = ''
        or position(lower(p_search) in lower(w.name)) > 0
        or exists (select 1 from memberships m join profiles p on p.id = m.user_id
          where m.workspace_id = w.id and m.role = 'owner' and p.contact_workspace is null
            and (position(lower(p_search) in lower(coalesce(p.name, ''))) > 0 or position(lower(p_search) in lower(coalesce(p.email, ''))) > 0)))
      and (not ('trial' = any (coalesce(p_filters, '{}'::text[])))
        or (w.trial_ends_at is not null and w.trial_ends_at > now() and w.trial_closed_at is null))
      and (not ('trial_ending' = any (coalesce(p_filters, '{}'::text[])))
        or (w.trial_ends_at is not null and w.trial_ends_at > now() and w.trial_ends_at <= now() + interval '7 days' and w.trial_closed_at is null))
  ), page as (
    select f.*, count(*) over () as total from found f
    order by lower(f.name), f.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  )
  select w.id, w.name, w.created_at, w.last_used_at, w.trial_ends_at, w.trial_closed_at, w.trial_grace_days, w.closed_because, w.deleting_at, w.over_limit_since,
    (select count(*)::int from memberships m where m.workspace_id = w.id),
    workspace_metric_count(w.id),
    (select count(*)::int from dashboards d where d.workspace_id = w.id),
    lim.metrics, lim.label, l.workspace_id is not null, l.set_by, l.set_by_person, l.set_at, w.total
  from page w
  left join workspace_limits l on l.workspace_id = w.id
  left join lateral workspace_limit_of(w.id) lim on true
  order by lower(w.name), w.id
$$;

revoke execute on function installation_users(text, text[], text[], int, int), installation_workspaces(text, text[], int, int, uuid) from public, anon, authenticated;
grant execute on function installation_users(text, text[], text[], int, int), installation_workspaces(text, text[], int, int, uuid) to service_role;
