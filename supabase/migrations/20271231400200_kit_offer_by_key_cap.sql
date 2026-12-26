-- Kit Offers sent with an Access Key (GLOSSARY: Kit Offer; spec 0005 partner kits): at most so many may wait, and at most so
-- many arrive in 24 hours, so a looping key cannot fill the table and the Audit Log. Counting, replacing the waiting offer of
-- the same kit and writing the new one happen under one lock per Workspace, so two calls cannot pass a limit together
-- (ZF4K2: too many wait; ZF4K3: too many today). Service role only. Additive.
create index kit_offers_by_key_day on kit_offers (workspace_id, offered_at) where access_key_id is not null;

create function offer_kit_by_key(
  p_workspace uuid, p_key bigint, p_pack text, p_name text, p_version text, p_file text, p_max_open int, p_max_day int
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  made kit_offers;
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-kit-offer:' || p_workspace::text));
  update kit_offers set state = 'withdrawn', file = null, decided_at = now()
    where workspace_id = p_workspace and access_key_id is not null and pack_id = p_pack and state = 'open';
  if (select count(*) from kit_offers where workspace_id = p_workspace and access_key_id is not null and state = 'open') >= p_max_open then
    raise exception 'Too many offers wait.' using errcode = 'ZF4K2';
  end if;
  if (select count(*) from kit_offers where workspace_id = p_workspace and access_key_id is not null and offered_at > now() - interval '24 hours') >= p_max_day then
    raise exception 'Too many offers today.' using errcode = 'ZF4K3';
  end if;
  insert into kit_offers (workspace_id, access_key_id, pack_id, name, version, file)
    values (p_workspace, p_key, p_pack, p_name, p_version, p_file) returning * into made;
  return to_jsonb(made) - 'file';
end $$;

revoke all on function offer_kit_by_key(uuid, bigint, text, text, text, text, int, int) from public, anon, authenticated;
grant execute on function offer_kit_by_key(uuid, bigint, text, text, text, text, int, int) to service_role;
