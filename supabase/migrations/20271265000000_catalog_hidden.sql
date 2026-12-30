-- Hide from lists in Metric Catalog entries (spec 0119, ticket #3220; GLOSSARY: Hidden Metric, Metric Catalog, Pack): an
-- entry a Pack brings may say that its Metric is made hidden. A display setting, never a permission. False means not hidden,
-- so an entry that says nothing keeps its stored form and its hash. The core checks the value before a Pack is installed, and
-- only a JSON true counts here. No demo row is touched.
alter table catalog_metrics add column hidden_from_lists boolean not null default false;

-- Installing and updating write it in the same transaction and under the same lock as the steps they wrap, as for Ask for a
-- note (20271241000000): the functions as they are keep their steps under another name.
alter function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) rename to install_pack_listed;
alter function public.update_pack(uuid, bigint, text, jsonb, jsonb) rename to update_pack_listed;

create or replace function public.install_pack(
  p_workspace uuid, p_by text, p_install jsonb, p_catalog jsonb, p_templates jsonb, p_designs jsonb, p_themes jsonb
) returns bigint
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  install_id bigint;
begin
  install_id := install_pack_listed(p_workspace, p_by, p_install, p_catalog, p_templates, p_designs, p_themes);
  update catalog_metrics c set hidden_from_lists = true
    from jsonb_array_elements(coalesce(p_catalog, '[]'::jsonb)) i
   where i.value->'hidden_from_lists' = 'true'::jsonb and c.workspace_id = p_workspace and c.pack_install_id = install_id and c.pack_key = i.value->>'key';
  return install_id;
end;
$function$;

create or replace function public.update_pack(p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
 returns void
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform update_pack_listed(p_workspace, p_install, p_by, p_install_row, p_ops);
  -- An entry that is inserted or replaced takes the setting of its new version, not hidden when it says nothing.
  update catalog_metrics c set hidden_from_lists = coalesce(i.value->'hidden_from_lists' = 'true'::jsonb, false)
    from jsonb_array_elements(coalesce(p_ops->'catalog'->'insert', '[]'::jsonb) || coalesce(p_ops->'catalog'->'replace', '[]'::jsonb)) i
   where c.workspace_id = p_workspace and c.pack_install_id = p_install and c.pack_key = i.value->>'key';
end;
$function$;

revoke all on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.update_pack(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.update_pack(uuid, bigint, text, jsonb, jsonb) to service_role;
-- Only the wrappers above run the steps they wrap: nothing else may skip a step.
revoke all on function public.install_pack_listed(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.update_pack_listed(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated, service_role;
