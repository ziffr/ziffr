-- The Audit Log line for a viewer raised to editor by an invitation names the level it was raised from (#2953; GLOSSARY: Invitation, Share).
-- `apply_invitation_shares` answers each raised Share with an extra key `from_role` ('viewer'); a new Share has none. Add-only for callers:
-- old app code reads only type and id and keeps working. The body is otherwise the one of 20270729900000, unchanged.
create or replace function apply_invitation_shares(p_invitation bigint, p_person text, p_apply bigint[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare inv record; ps record; sharer text; owner_of text; eff text; now_role text; give text; made jsonb := '[]';
begin
  select id, workspace_id, created_by into inv from invitations where id = p_invitation and accepted_at is not null and accepted_by = p_person and email is not null
    and revoked_at is null and expires_at > now() for update;
  if not found then return made; end if;
  select role into eff from memberships where workspace_id = inv.workspace_id and user_id = p_person;
  if eff is null then return made; end if;
  select role into sharer from memberships where workspace_id = inv.workspace_id and user_id = inv.created_by;
  for ps in select * from invitation_shares where invitation_id = inv.id and applied_at is null order by id loop
    continue when p_apply is null or not (ps.id = any(p_apply)) or sharer is null or sharer not in ('owner', 'admin', 'member');
    execute format('select owner_id from %I where id = $1 and workspace_id = $2', case ps.object_type when 'metric' then 'metrics' when 'dashboard' then 'dashboards' else 'decks' end)
      into owner_of using ps.object_id, inv.workspace_id;
    continue when owner_of is distinct from inv.created_by or owner_of = p_person;
    select role into now_role from shares where workspace_id = inv.workspace_id and object_type = ps.object_type and object_id = ps.object_id and user_id = p_person;
    give := case when eff = 'guest' then 'viewer' else ps.role end;
    if now_role is null then
      insert into shares (workspace_id, object_type, object_id, user_id, role) values (inv.workspace_id, ps.object_type, ps.object_id, p_person, give);
      made := made || jsonb_build_object('type', ps.object_type, 'id', ps.object_id);
    elsif now_role = 'viewer' and give = 'editor' then
      update shares set role = 'editor' where workspace_id = inv.workspace_id and object_type = ps.object_type and object_id = ps.object_id and user_id = p_person;
      made := made || jsonb_build_object('type', ps.object_type, 'id', ps.object_id, 'from_role', 'viewer');
    end if;
    update invitation_shares set applied_at = now() where id = ps.id;
  end loop;
  -- What was not applied (not checked, refused by the Guest rule, not the sharer's any more) is gone, never left to be applied later.
  delete from invitation_shares where invitation_id = inv.id and applied_at is null;
  return made;
end $$;
