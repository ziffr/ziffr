-- An Organisation made on the spot for a person's first Workspace is named after that person ("Ada's Organisation", else
-- "Your Organisation"), not after the Workspace (#2117). The trigger that names it at the Workspace insert does not know who is
-- creating the Workspace; the first Owner's membership does, and it is the moment organisation_first_admin already acts on,
-- through the marker created_for_workspace_id. So that function (copied from 20270415100000_organisations.sql, only the name
-- added) renames the Organisation in the same update that consumes the marker. Existing Organisations are not renamed.
-- The rule is also in packages/core/src/organisations.ts (defaultOrganisationName), which the New-Workspace step shows.
create or replace function organisation_first_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare org uuid;
begin
  if new.role = 'owner' and installation_hosted() then
    update organisations o set created_for_workspace_id = null,
      name = coalesce(
        (select left(btrim(p.name), 60) || '''s Organisation' from profiles p where p.id = new.user_id and btrim(coalesce(p.name, '')) <> ''),
        'Your Organisation')
      where o.created_for_workspace_id = new.workspace_id and not o.implicit
      returning o.id into org;
    if org is not null and not exists (select 1 from organisation_admins a where a.organisation_id = org) then
      insert into organisation_admins (organisation_id, person_id) values (org, new.user_id) on conflict do nothing;
    end if;
  end if;
  return new;
end $$;
