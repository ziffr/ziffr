-- Kit Offers (spec 0005): two things a key's offer depends on.

-- A revoked key's waiting offers are taken back, however the key was revoked, so they stop counting against the cap.
create function revoked_key_withdraws_kit_offers() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update kit_offers set state = 'withdrawn', file = null, decided_at = now() where access_key_id = new.id and state = 'open';
  return new;
end $$;
create trigger revoked_key_withdraws_kit_offers after update of revoked_at on access_keys
  for each row when (old.revoked_at is null and new.revoked_at is not null) execute function revoked_key_withdraws_kit_offers();

-- That a Starter Kit ever came from a partner is kept for as long as it is installed: kit_connection_id is emptied when the
-- connection is deleted, so it cannot say this.
alter table pack_installs add column from_partner boolean not null default false;
update pack_installs set from_partner = true where kit_connection_id is not null;

create or replace function install_pack_from_kit(
  p_connection uuid, p_workspace uuid, p_by text, p_install jsonb, p_catalog jsonb, p_templates jsonb, p_designs jsonb, p_themes jsonb, p_looks jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  made jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform 1 from kit_connections where id = p_connection and workspace_id = p_workspace for share;
  if not found then raise exception 'The Kit Connection has ended.' using errcode = 'ZF4K1'; end if;
  made := install_pack_with_looks(p_workspace, p_by, p_install, p_catalog, p_templates, p_designs, p_themes, p_looks);
  update pack_installs set kit_connection_id = p_connection, from_partner = true where id = (made->>'id')::bigint and workspace_id = p_workspace;
  return made;
end $$;

create or replace function update_pack_from_kit(p_connection uuid, p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
  returns jsonb language plpgsql security definer set search_path = public as $$
declare
  done jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform 1 from pack_installs where id = p_install and workspace_id = p_workspace and kit_connection_id = p_connection for update;
  if not found then raise exception 'Not installed from this Kit Connection.' using errcode = 'ZF4K1'; end if;
  done := update_pack_with_looks(p_workspace, p_install, p_by, p_install_row, p_ops);
  update pack_installs set kit_connection_id = p_connection, from_partner = true where id = p_install and workspace_id = p_workspace;
  return done;
end $$;

-- An offer by the Workspace's own repository updates only what its people or such a key brought in as a file; checked under
-- the same lock as every install.
create function update_pack_from_repository(p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
  returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform 1 from pack_installs where id = p_install and workspace_id = p_workspace and source = 'upload' and not from_partner and kit_connection_id is null for update;
  if not found then raise exception 'Not installed from a file.' using errcode = 'ZF4K1'; end if;
  return update_pack_with_looks(p_workspace, p_install, p_by, p_install_row, p_ops);
end $$;

revoke all on function revoked_key_withdraws_kit_offers() from public, anon, authenticated;
revoke all on function update_pack_from_repository(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function update_pack_from_repository(uuid, bigint, text, jsonb, jsonb) to service_role;
