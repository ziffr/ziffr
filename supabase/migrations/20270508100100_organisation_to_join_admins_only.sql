-- A new Workspace joins the Organisation its creator ADMINISTERS, not any Organisation of a Workspace they own (#2103,
-- spec 0086: a Workspace Owner is not thereby an Organisation Admin; an Owner by hand-over or invitation must not land a new
-- Workspace in someone else's Organisation). Null when none: the insert then makes a new Organisation. Hosted only.
create or replace function organisation_to_join(p_person text) returns uuid
language sql stable security definer set search_path = public as $$
  select a.organisation_id from organisation_admins a
  join organisations o on o.id = a.organisation_id
  where a.person_id = p_person and not o.implicit and installation_hosted()
  order by o.created_at, o.id
  limit 1;
$$;
revoke execute on function organisation_to_join(text) from public, anon, authenticated;
grant execute on function organisation_to_join(text) to service_role;
