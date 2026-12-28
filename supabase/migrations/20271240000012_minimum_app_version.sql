-- The Minimum Version (GLOSSARY.md, docker/README.md "Upgrading"): the oldest Ziffr release whose app still works with
-- this database. A migration that removes something the app of an earlier release uses (a table, a column, a function)
-- raises it, before the removal: `select public.raise_minimum_app_version('X.Y.Z');` with the release it ships in.
-- scripts/minimum-version.test.mjs fails when a table or column is dropped without it. docker/migrate.mjs reads it to
-- decide whether an older release may start on a database a newer one has migrated.
create table public.schema_floor (
  id boolean primary key default true check (id),
  min_app_version text not null check (min_app_version ~ '^[0-9]+\.[0-9]+\.[0-9]+$')
);
alter table public.schema_floor enable row level security;
revoke all on public.schema_floor from anon, authenticated, service_role;
insert into public.schema_floor (min_app_version) values ('0.0.0');

-- Only migrations call it (their owner); it never lowers the value.
create function public.raise_minimum_app_version(version text) returns void
language sql set search_path = '' as $$
  update public.schema_floor set min_app_version = version
   where string_to_array(version, '.')::int[] > string_to_array(min_app_version, '.')::int[];
$$;
revoke execute on function public.raise_minimum_app_version(text) from public, anon, authenticated, service_role;

-- What docker/migrate.mjs needs before it pushes: the applied migrations and the Minimum Version. service_role only:
-- it is for the migrate step, not for anyone signed in.
create function public.schema_state() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return jsonb_build_object(
    'applied', (select coalesce(jsonb_agg(version), '[]'::jsonb) from supabase_migrations.schema_migrations),
    'minimum', (select min_app_version from public.schema_floor));
end;
$$;
revoke execute on function public.schema_state() from public, anon, authenticated;
grant execute on function public.schema_state() to service_role;
