-- The Showcase flag, second part (#2388): the lists the test that keeps the Showcase decisions complete reads
-- (showcase-tables.db.test.ts). Read from the catalogue, not information_schema, which shows only what the caller holds a
-- grant on: a table with every grant revoked would be missing from it.

-- Every table that names a Workspace: workspace_id, an Offer's two ends, or the mark of a made-up person.
create function demo_all_workspace_tables() returns setof text language sql stable set search_path = public as $$
  select distinct c.relname::text from pg_class c
  join pg_attribute a on a.attrelid = c.oid and a.attname in ('workspace_id', 'source_workspace_id', 'target_workspace_id', 'made_up_in')
    and not a.attisdropped and a.attnum > 0
  where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') order by 1
$$;

-- Every table that refuses a Showcase Workspace: those with practice_refuses (which acts for a Showcase too) and the ones
-- with the Showcase's own trigger.
create function showcase_refused_tables() returns setof text language sql stable set search_path = public as $$
  select distinct c.relname::text from pg_trigger g join pg_class c on c.oid = g.tgrelid
  where g.tgname in ('practice_refuses', 'showcase_refuses') and not g.tgisinternal order by 1
$$;
revoke execute on function demo_all_workspace_tables(), showcase_refused_tables() from public, anon, authenticated;
grant execute on function demo_all_workspace_tables(), showcase_refused_tables() to service_role;
