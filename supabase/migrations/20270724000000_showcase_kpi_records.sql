-- Proposed against built key numbers of a Showcase (GLOSSARY: Showcase KPI Record). Add-only. No workspace_id and no person
-- column, and no demo row is touched. Written only by the core through the service role: Row Level Security is on with no
-- policy and every grant is revoked from the browser's roles. No company or person names are stored (the core leaves such
-- rows out). A Partner records only once an Installation Admin switched it on; the rows go with their Showcase's record,
-- and so with its Partner.

alter table showcase_partners add column record_kpis boolean not null default false;

create table showcase_kpi_records (
  id bigint generated always as identity primary key,
  showcase_uuid uuid not null references showcases (id) on delete cascade,
  industry text not null check (char_length(industry) between 1 and 60),
  use_type text not null check (use_type in ('company-dashboard', 'team-monitoring', 'project', 'personal', 'portfolio', 'other')),
  outcome text not null check (outcome in ('kept', 'changed', 'removed', 'added')),
  proposed_name text check (char_length(proposed_name) <= 80),
  proposed_unit text check (char_length(proposed_unit) <= 20),
  proposed_direction text check (proposed_direction in ('up', 'down', 'range')),
  built_name text check (char_length(built_name) <= 80),
  built_unit text check (char_length(built_unit) <= 20),
  built_direction text check (built_direction in ('up', 'down', 'range')),
  recorded_at timestamptz not null default now()
);
create index showcase_kpi_records_showcase on showcase_kpi_records (showcase_uuid);
alter table showcase_kpi_records enable row level security;
revoke all on showcase_kpi_records from public, anon, authenticated;

-- One step, so a rebuild can never leave a Showcase counted twice: its rows go and, where the Partner records, the new ones
-- come. The row lock on the Showcase record puts two builds of one Showcase one after the other.
create function record_showcase_kpis(p_showcase text, p_rows jsonb) returns integer
language plpgsql set search_path = public as $$
declare
  v_showcase uuid;
  v_partner uuid;
  v_count integer := 0;
begin
  select id, partner_id into v_showcase, v_partner from showcases where showcase_id = p_showcase for update;
  if v_showcase is null then
    return 0;
  end if;
  delete from showcase_kpi_records where showcase_uuid = v_showcase;
  if not exists (select 1 from showcase_partners where id = v_partner and record_kpis) then
    return 0;
  end if;
  insert into showcase_kpi_records (showcase_uuid, industry, use_type, outcome, proposed_name, proposed_unit, proposed_direction, built_name, built_unit, built_direction)
  select v_showcase, r.industry, r.use_type, r.outcome, r.proposed_name, r.proposed_unit, r.proposed_direction, r.built_name, r.built_unit, r.built_direction
  from jsonb_to_recordset(p_rows) as r(industry text, use_type text, outcome text, proposed_name text, proposed_unit text, proposed_direction text, built_name text, built_unit text, built_direction text)
  limit 2000;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
revoke all on function record_showcase_kpis(text, jsonb) from public, anon, authenticated;
grant execute on function record_showcase_kpis(text, jsonb) to service_role;
