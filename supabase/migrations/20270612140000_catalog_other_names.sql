-- Other Names in Metric Catalog entries (ticket #2507; GLOSSARY: Other Name, Metric Catalog, Pack): an entry a Pack
-- brings may carry the short words its Metric answers to, written by the Pack's author for everyone. Like the entry's
-- description they are the Pack's own public text, so they are stored as they are; the core has checked them (at most 10,
-- each plain text of at most 60 characters) before a Pack is installed, and checks them again when a Metric is made from
-- the entry. Entries every Workspace has carry none (null). No demo row is touched.
alter table catalog_metrics add column other_names text[] constraint catalog_metrics_other_names_count check (other_names is null or cardinality(other_names) <= 10);

-- Installing and updating write them in the same transaction and under the same lock as the steps they wrap, as for the
-- Totals (20270207200000): the functions as they are keep their steps under another name.
alter function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) rename to install_pack_unnamed;
alter function public.update_pack(uuid, bigint, text, jsonb, jsonb) rename to update_pack_unnamed;

create or replace function public.install_pack(
  p_workspace uuid, p_by text, p_install jsonb, p_catalog jsonb, p_templates jsonb, p_designs jsonb, p_themes jsonb
) returns bigint
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  install_id bigint;
begin
  install_id := install_pack_unnamed(p_workspace, p_by, p_install, p_catalog, p_templates, p_designs, p_themes);
  update catalog_metrics c set other_names = array(select t.x from jsonb_array_elements_text(i.value->'other_names') with ordinality t(x, n) order by t.n)
    from jsonb_array_elements(coalesce(p_catalog, '[]'::jsonb)) i
   where jsonb_typeof(i.value->'other_names') = 'array' and jsonb_array_length(i.value->'other_names') > 0
     and c.workspace_id = p_workspace and c.pack_install_id = install_id and c.pack_key = i.value->>'key';
  return install_id;
end;
$function$;

create or replace function public.update_pack(p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
 returns void
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform update_pack_unnamed(p_workspace, p_install, p_by, p_install_row, p_ops);
  -- An entry that is inserted or replaced takes the words of its new version, none when it brings none.
  update catalog_metrics c set other_names = case when jsonb_typeof(i.value->'other_names') = 'array' and jsonb_array_length(i.value->'other_names') > 0
                                                  then array(select t.x from jsonb_array_elements_text(i.value->'other_names') with ordinality t(x, n) order by t.n) end
    from jsonb_array_elements(coalesce(p_ops->'catalog'->'insert', '[]'::jsonb) || coalesce(p_ops->'catalog'->'replace', '[]'::jsonb)) i
   where c.workspace_id = p_workspace and c.pack_install_id = p_install and c.pack_key = i.value->>'key';
end;
$function$;

revoke all on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.update_pack(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.update_pack(uuid, bigint, text, jsonb, jsonb) to service_role;
-- Only the wrappers above run the steps they wrap: nothing else may skip a step.
revoke all on function public.install_pack_unnamed(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.update_pack_unnamed(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated, service_role;
