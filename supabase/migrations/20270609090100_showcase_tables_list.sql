-- The Showcase flag, second part (#2388): the list of every table with a workspace_id, for the test that keeps the Showcase
-- decisions complete (showcase-tables.db.test.ts).
create function demo_all_workspace_tables() returns setof text language sql stable set search_path = public as $$
  select c.table_name::text from information_schema.columns c
  join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
  where c.table_schema = 'public' and c.column_name = 'workspace_id' order by 1
$$;
revoke execute on function demo_all_workspace_tables() from public, anon, authenticated;
grant execute on function demo_all_workspace_tables() to service_role;
