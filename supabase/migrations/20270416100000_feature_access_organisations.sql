-- Feature Access by Organisation (spec 0086 step 2, ticket #1961; GLOSSARY: Feature Access, Organisation, Size): what Ziffr Cloud
-- pushed for one Organisation, the Size it is booked for and its overrides, next to the per-account tables of spec 0081, which stay.
-- A Workspace gets its Organisation's row if there is one, else its Billing Owner's account row (the core's rule), so nothing
-- changes for anyone until Ziffr Cloud pushes by Organisation. The tables hold no Workspace data and are service role only.
-- None of these rows is demo data and none belongs to a Workspace; they are listed closed for the demo all the same.
create table feature_access_organisations (
  organisation_id uuid primary key references organisations(id) on delete cascade,
  size text check (size is null or char_length(size) between 1 and 60),
  set_at timestamptz not null default now()
);

create table feature_access_organisation_overrides (
  organisation_id uuid not null references organisations(id) on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,59}$'),
  value jsonb not null check (jsonb_typeof(value) in ('boolean', 'number')),
  reason text not null check (char_length(reason) between 1 and 200),
  -- After this moment the override counts for nothing; null for none.
  ends_at timestamptz,
  set_at timestamptz not null default now(),
  primary key (organisation_id, key)
);

alter table feature_access_organisations enable row level security;
alter table feature_access_organisation_overrides enable row level security;
revoke all on table feature_access_organisations, feature_access_organisation_overrides from public, anon, authenticated;

-- A push replaces the Organisation's Size and overrides in one transaction, as feature_access_set_account does for an account.
create function feature_access_set_organisation(p_organisation uuid, p_size text, p_overrides jsonb) returns void
language plpgsql security invoker set search_path = public as $$
begin
  insert into feature_access_organisations (organisation_id, size, set_at) values (p_organisation, p_size, now())
    on conflict (organisation_id) do update set size = excluded.size, set_at = excluded.set_at;
  delete from feature_access_organisation_overrides where organisation_id = p_organisation;
  insert into feature_access_organisation_overrides (organisation_id, key, value, reason, ends_at)
    select p_organisation, o->>'key', o->'value', o->>'reason', nullif(o->>'endsAt', '')::timestamptz from jsonb_array_elements(p_overrides) o;
end $$;
revoke all on function feature_access_set_organisation(uuid, text, jsonb) from public, anon, authenticated;
grant execute on function feature_access_set_organisation(uuid, text, jsonb) to service_role;

insert into demo_closed_tables (table_name, reason) values
  ('feature_access_organisations', 'What Ziffr Cloud set for an Organisation; nobody changes it from the demo (spec 0086).'),
  ('feature_access_organisation_overrides', 'Overrides Ziffr Cloud set for an Organisation; nobody changes them from the demo (spec 0086).')
on conflict (table_name) do nothing;
