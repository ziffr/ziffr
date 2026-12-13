-- Invite and share in one step (#2942; GLOSSARY: Invitation, Share). An invitation by email can carry pending shares: Shares of one
-- Metric, dashboard or deck that take effect only when the invitation is accepted, in the same transaction as the membership.
-- A row names the thing by type and id and the level (Viewer or Editor); it holds no content, no name and no address, so nothing
-- here needs sealing or erasing on its own: it goes with its invitation (cascade; erase_person deletes the invitation of an address).
-- Written and read only by the core; nothing here is reachable from a browser.
create table invitation_shares (
  id bigint generated always as identity primary key,
  invitation_id bigint not null references invitations(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  object_type text not null check (object_type in ('metric', 'dashboard', 'deck')),
  object_id int not null,
  role text not null check (role in ('viewer', 'editor')),
  created_at timestamptz not null default now(),
  -- Set when the Share was made on accept; a row never applied is deleted at accept, so none is left over.
  applied_at timestamptz,
  unique (invitation_id, object_type, object_id)
);
create index on invitation_shares (workspace_id, object_type, object_id);
alter table invitation_shares enable row level security;
revoke all on table invitation_shares from public, anon, authenticated;

-- No person columns: the sharer is the invitation's created_by, the invitee its address; both are in invitations and erased with it.

-- The demo and the Practice and Showcase Workspaces: inviting reaches outside, so none of it is stored there (as invitations itself).
insert into demo_closed_tables (table_name, reason) values
  ('invitation_shares', 'Invitations are never made in the demo, so neither are their pending Shares.')
on conflict (table_name) do nothing;
select attach_demo_guard('invitation_shares');
create trigger practice_refuses before insert or update on invitation_shares for each row execute function practice_refuses();

-- Revoking an invitation takes its pending shares with it.
create function invitation_shares_on_revoke() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from invitation_shares where invitation_id = new.id and applied_at is null;
  return new;
end $$;
create trigger invitation_shares_on_revoke after update of revoked_at on invitations
  for each row when (new.revoked_at is not null and old.revoked_at is null) execute function invitation_shares_on_revoke();

-- The invitation and its pending share in ONE transaction. The core has checked who may invite and share; the database checks the
-- facts again that it can: the sharer is a member who may share and owns the thing, and a Guest is only ever given a view.
-- Everything the trial limits refuse (ZF435, ZF436, ZF439) comes from the insert into invitations and passes through.
create function invite_and_share(
  p_workspace uuid, p_token_hash text, p_email text, p_role text, p_created_by text, p_expires timestamptz, p_address_key text,
  p_type text, p_object int, p_share_role text
) returns bigint language plpgsql security definer set search_path = public as $$
declare made bigint; owner_of text; sharer text;
begin
  if p_role not in ('member', 'guest') or p_share_role not in ('viewer', 'editor') or (p_role = 'guest' and p_share_role <> 'viewer') then
    raise exception 'invite_and_share: not allowed' using errcode = 'ZF4S1';
  end if;
  select role into sharer from memberships where workspace_id = p_workspace and user_id = p_created_by;
  if sharer is null or sharer not in ('owner', 'admin', 'member') then raise exception 'invite_and_share: not allowed' using errcode = 'ZF4S1'; end if;
  execute format('select owner_id from %I where id = $1 and workspace_id = $2', case p_type when 'metric' then 'metrics' when 'dashboard' then 'dashboards' when 'deck' then 'decks' end)
    into owner_of using p_object, p_workspace;
  if owner_of is distinct from p_created_by then raise exception 'invite_and_share: not allowed' using errcode = 'ZF4S1'; end if;
  -- Pending shares of invitations that ran out are of no use any more.
  delete from invitation_shares s using invitations i where s.invitation_id = i.id and s.workspace_id = p_workspace and i.expires_at <= now() and s.applied_at is null;
  insert into invitations (workspace_id, token_hash, email, role, created_by, expires_at, address_key)
    values (p_workspace, p_token_hash, p_email, p_role, p_created_by, p_expires, p_address_key) returning id into made;
  insert into invitation_shares (invitation_id, workspace_id, object_type, object_id, role) values (made, p_workspace, p_type, p_object, p_share_role);
  return made;
end $$;
revoke execute on function invite_and_share(uuid, text, text, text, text, timestamptz, text, text, int, text) from public, anon, authenticated;
grant execute on function invite_and_share(uuid, text, text, text, text, timestamptz, text, text, int, text) to service_role;

-- Accepting, as it was (people_in_trial), now also applying the pending shares in the same transaction as the membership. `p_apply`
-- lists the ids of pending shares the core has checked a Guest may still receive; none given applies none. Of those, a Share is made
-- only if the thing still exists in the Workspace, the sharer still owns it and is still a member who may share, and a Guest only
-- ever gets a view. Every pending share left over is deleted. A failure anywhere takes the membership back with it.
drop function accept_email_invitation(bigint, text);
create function accept_email_invitation(p_invitation bigint, p_person text, p_apply bigint[] default null) returns text
language plpgsql security definer set search_path = public as $$
declare inv record; ps record; sharer text; owner_of text; eff text; now_role text; give text;
begin
  select id, workspace_id, role, email, created_by, revoked_at, accepted_at, expires_at into inv from invitations where id = p_invitation for update;
  if not found or inv.email is null or inv.revoked_at is not null or inv.accepted_at is not null or inv.expires_at <= now() then return 'gone'; end if;
  perform 1 from workspaces where id = inv.workspace_id for update;
  -- Inside one block, so a refusal takes the mark back with it.
  begin
    update invitations set accepted_at = now(), accepted_by = p_person where id = inv.id;
    if not exists (select 1 from memberships where workspace_id = inv.workspace_id and user_id = p_person) then
      insert into memberships (workspace_id, user_id, role) values (inv.workspace_id, p_person, inv.role);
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
      elsif now_role = 'viewer' and give = 'editor' then
        update shares set role = 'editor' where workspace_id = inv.workspace_id and object_type = ps.object_type and object_id = ps.object_id and user_id = p_person;
      end if;
      update invitation_shares set applied_at = now() where id = ps.id;
    end loop;
    delete from invitation_shares where invitation_id = inv.id and applied_at is null;
  exception when sqlstate 'ZF435' then
    return 'full';
  end;
  return 'ok';
end $$;
revoke execute on function accept_email_invitation(bigint, text, bigint[]) from public, anon, authenticated;
grant execute on function accept_email_invitation(bigint, text, bigint[]) to service_role;
