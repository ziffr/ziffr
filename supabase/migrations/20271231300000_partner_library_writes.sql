-- The Partner Library's two writes (GLOSSARY: Partner Library, Partner Kit; spec 0005 partner kits), each in one step under a
-- lock on the partner's Workspace row: so a removal cannot take a version added meanwhile with its kit, a refused version
-- leaves no empty kit, and the limits hold when requests run side by side. Service role only; the caller has checked who
-- asks. Additive.
create function partner_kit_add(p_workspace uuid, p_pack text, p_name text, p_version text, p_file text, p_person text, p_max_kits int, p_max_versions int, p_max_bytes bigint)
returns jsonb language plpgsql set search_path = public as $$
declare kit uuid;
begin
  perform 1 from workspaces where id = p_workspace for no key update;
  select id into kit from partner_kits where workspace_id = p_workspace and pack_id = p_pack;
  if exists (select 1 from partner_kit_versions where kit_id = kit and version = p_version) then
    return jsonb_build_object('refused', 'exists');
  end if;
  if kit is null and (select count(*) from partner_kits where workspace_id = p_workspace) >= p_max_kits then
    return jsonb_build_object('refused', 'kits');
  end if;
  if (select count(*) from partner_kit_versions where kit_id = kit) >= p_max_versions then
    return jsonb_build_object('refused', 'versions');
  end if;
  if (select coalesce(sum(octet_length(file)), 0) from partner_kit_versions where workspace_id = p_workspace) + octet_length(p_file) > p_max_bytes then
    return jsonb_build_object('refused', 'bytes');
  end if;
  if kit is null then
    insert into partner_kits (workspace_id, pack_id, name) values (p_workspace, p_pack, p_name) returning id into kit;
  else
    update partner_kits set name = p_name where id = kit;
  end if;
  insert into partner_kit_versions (kit_id, workspace_id, version, file, added_by) values (kit, p_workspace, p_version, p_file, p_person);
  return jsonb_build_object('kit', kit);
end $$;

-- Removes one version of this Workspace's library, and the kit with its last one. Null when there is no such version.
create function partner_kit_remove(p_workspace uuid, p_version uuid)
returns jsonb language plpgsql set search_path = public as $$
declare gone record; found_kit record;
begin
  perform 1 from workspaces where id = p_workspace for no key update;
  delete from partner_kit_versions where id = p_version and workspace_id = p_workspace returning kit_id, version into gone;
  if not found then
    return null;
  end if;
  select name, pack_id into found_kit from partner_kits where id = gone.kit_id;
  delete from partner_kits k where k.id = gone.kit_id and not exists (select 1 from partner_kit_versions v where v.kit_id = k.id);
  return jsonb_build_object('kit', gone.kit_id, 'name', found_kit.name, 'pack', found_kit.pack_id, 'version', gone.version);
end $$;

revoke all on function partner_kit_add(uuid, text, text, text, text, text, int, int, bigint) from public, anon, authenticated;
revoke all on function partner_kit_remove(uuid, uuid) from public, anon, authenticated;
grant execute on function partner_kit_add(uuid, text, text, text, text, text, int, int, bigint) to service_role;
grant execute on function partner_kit_remove(uuid, uuid) to service_role;
