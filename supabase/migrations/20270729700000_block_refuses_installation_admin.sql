-- An Installation Admin counts as an Admin of the implicit Organisation (they administer it by being the operator), so the screens refuse to
-- block one, as they refuse to block an Organisation Admin. Same function as before otherwise: same lock order (organisation_block lock, then
-- Owners, then the Workspace row), same grants.
create or replace function block_organisation_person(p_org uuid, p_person text, p_by text, p_note text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  ws record; others int;
begin
  perform pg_advisory_xact_lock(hashtext('organisation_block:' || p_org::text));
  if exists (select 1 from organisation_admins a where a.organisation_id = p_org and a.person_id = p_person) then return 'admin'; end if;
  if exists (select 1 from organisations o where o.id = p_org and o.implicit)
     and exists (select 1 from installation_admins i where i.person_id = p_person) then return 'admin'; end if;
  if exists (select 1 from organisation_blocks b where b.organisation_id = p_org and b.person_id = p_person) then return 'already'; end if;
  if not exists (select 1 from memberships m join workspaces w on w.id = m.workspace_id
                 where w.organisation_id = p_org and w.id <> 'd3e00000-0000-4000-8000-000000000001' and m.user_id = p_person) then return 'none'; end if;
  for ws in
    select w.id, w.name from memberships m join workspaces w on w.id = m.workspace_id
    where w.organisation_id = p_org and w.id <> 'd3e00000-0000-4000-8000-000000000001' and m.user_id = p_person and m.role = 'owner'
  loop
    select count(*) into others from memberships o
    where o.workspace_id = ws.id and o.role = 'owner' and o.user_id <> p_person and not person_blocked_in(o.user_id, ws.id);
    if others = 0 then return 'last:' || ws.name; end if;
  end loop;
  insert into organisation_blocks (organisation_id, person_id, blocked_by, note) values (p_org, p_person, p_by, p_note);
  return 'blocked';
end $$;
revoke execute on function block_organisation_person(uuid, text, text, text) from public, anon, authenticated;
grant execute on function block_organisation_person(uuid, text, text, text) to service_role;
