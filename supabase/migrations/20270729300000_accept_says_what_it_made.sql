-- Accepting an invitation now says what it did (#2953; GLOSSARY: Invitation, Share). The core re-checks a Guest's new Shares after
-- the accept. It used to read the role before this step and the applied rows after it, so a race or a failed read could keep or
-- cost access. The function now answers from inside its own transaction: the role it found, whether it made the membership, and
-- the Shares it created (never one the person already had). Everything else is as in invitation_shares.
drop function accept_email_invitation(bigint, text, bigint[]);
create function accept_email_invitation(p_invitation bigint, p_person text, p_apply bigint[] default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare inv record; ps record; sharer text; owner_of text; eff text; now_role text; give text; joined boolean := false; made jsonb := '[]';
begin
  select id, workspace_id, role, email, created_by, revoked_at, accepted_at, expires_at into inv from invitations where id = p_invitation for update;
  if not found or inv.email is null or inv.revoked_at is not null or inv.accepted_at is not null or inv.expires_at <= now() then return jsonb_build_object('result', 'gone'); end if;
  perform 1 from workspaces where id = inv.workspace_id for update;
  -- Inside one block, so a refusal takes the mark back with it.
  begin
    update invitations set accepted_at = now(), accepted_by = p_person where id = inv.id;
    if not exists (select 1 from memberships where workspace_id = inv.workspace_id and user_id = p_person) then
      insert into memberships (workspace_id, user_id, role) values (inv.workspace_id, p_person, inv.role);
      joined := true;
    end if;
    select role into eff from memberships where workspace_id = inv.workspace_id and user_id = p_person;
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
      end if;
      update invitation_shares set applied_at = now() where id = ps.id;
    end loop;
    delete from invitation_shares where invitation_id = inv.id and applied_at is null;
  exception when sqlstate 'ZF435' then
    return jsonb_build_object('result', 'full');
  end;
  return jsonb_build_object('result', 'ok', 'role', eff, 'joined', joined, 'made', made);
end $$;
revoke execute on function accept_email_invitation(bigint, text, bigint[]) from public, anon, authenticated;
grant execute on function accept_email_invitation(bigint, text, bigint[]) to service_role;
