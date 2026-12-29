-- Ask for a note in Metric Catalog entries (spec 0064, ticket #1316; GLOSSARY: Value Note, Metric Catalog, Pack): an entry a Pack
-- brings may say when its Metric asks for a note. Only the setting, never a note. Null means the default ("always"), so an entry that
-- says nothing keeps its stored form and its hash. The core checks the value before a Pack is installed. No demo row is touched.
alter table catalog_metrics add column ask_note text constraint catalog_metrics_ask_note_check check (ask_note in ('always', 'off_target_or_unusual', 'never'));

-- Installing and updating write it in the same transaction and under the same lock as the steps they wrap, as for the Other Names
-- (20270612140000): the functions as they are keep their steps under another name.
alter function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) rename to install_pack_noteless;
alter function public.update_pack(uuid, bigint, text, jsonb, jsonb) rename to update_pack_noteless;

create or replace function public.install_pack(
  p_workspace uuid, p_by text, p_install jsonb, p_catalog jsonb, p_templates jsonb, p_designs jsonb, p_themes jsonb
) returns bigint
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  install_id bigint;
begin
  install_id := install_pack_noteless(p_workspace, p_by, p_install, p_catalog, p_templates, p_designs, p_themes);
  update catalog_metrics c set ask_note = i.value->>'ask_note'
    from jsonb_array_elements(coalesce(p_catalog, '[]'::jsonb)) i
   where i.value->>'ask_note' is not null and c.workspace_id = p_workspace and c.pack_install_id = install_id and c.pack_key = i.value->>'key';
  return install_id;
end;
$function$;

create or replace function public.update_pack(p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
 returns void
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform update_pack_noteless(p_workspace, p_install, p_by, p_install_row, p_ops);
  -- An entry that is inserted or replaced takes the setting of its new version, the default when it says nothing.
  update catalog_metrics c set ask_note = i.value->>'ask_note'
    from jsonb_array_elements(coalesce(p_ops->'catalog'->'insert', '[]'::jsonb) || coalesce(p_ops->'catalog'->'replace', '[]'::jsonb)) i
   where c.workspace_id = p_workspace and c.pack_install_id = p_install and c.pack_key = i.value->>'key';
end;
$function$;

revoke all on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.update_pack(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.update_pack(uuid, bigint, text, jsonb, jsonb) to service_role;
-- Only the wrappers above run the steps they wrap: nothing else may skip a step.
revoke all on function public.install_pack_noteless(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.update_pack_noteless(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated, service_role;
