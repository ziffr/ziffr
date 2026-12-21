-- Content (GLOSSARY: Content, Dashboard, Version): when each of these dashboards was last changed, read from its Versions,
-- which every change to a dashboard or one of its widgets records. One call for the whole list. The Version that keeps
-- the state "before version history" is not a change and is left out, so a dashboard never edited returns no row.
create function dashboard_change_times(p_workspace uuid, p_ids int[])
returns table (dashboard_id int, changed_at timestamptz)
language sql stable set search_path = public as $$
  select v.object_id, max(v.updated_at)
  from versions v
  join dashboards d on d.id = v.object_id and d.workspace_id = p_workspace
  where v.object_type = 'dashboard' and v.object_id = any(p_ids) and v.message is distinct from 'Before version history'
  group by v.object_id
$$;
revoke all on function dashboard_change_times(uuid, int[]) from public, anon, authenticated;
grant execute on function dashboard_change_times(uuid, int[]) to service_role;
