-- A suggested Allowed range on a Metric Catalog entry (spec 0107, ticket #2585; GLOSSARY: Allowed range, Metric Catalog,
-- Pack). A starter kit's author may suggest the lowest and highest value an entry's Metric can hold (0 to 100 for a share).
-- It is the Pack's own public suggestion, stored as it is; the core checked it (finite, in order, none for a Derived Metric
-- or a Total) before the kit was installed. It is only kept on the entry: no Metric is given a range from it while the
-- range is off for people, and an update never changes a Metric. Existing entries keep null; no demo row is touched.
alter table catalog_metrics add column allowed_min numeric, add column allowed_max numeric;
alter table catalog_metrics add constraint catalog_allowed_in_order check (allowed_min is null or allowed_max is null or allowed_min <= allowed_max);
alter table catalog_metrics add constraint catalog_computed_no_allowed check ((formula is null and total is null) or (allowed_min is null and allowed_max is null));

-- Installing and updating write them in the same transaction and under the same lock as the steps they wrap, as for
-- Other Names (20270612140000): the functions as they are keep their steps under another name.
alter function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) rename to install_pack_unranged;
alter function public.update_pack(uuid, bigint, text, jsonb, jsonb) rename to update_pack_unranged;

create or replace function public.install_pack(
  p_workspace uuid, p_by text, p_install jsonb, p_catalog jsonb, p_templates jsonb, p_designs jsonb, p_themes jsonb
) returns bigint
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  install_id bigint;
begin
  install_id := install_pack_unranged(p_workspace, p_by, p_install, p_catalog, p_templates, p_designs, p_themes);
  update catalog_metrics c set allowed_min = (i.value->>'allowed_min')::numeric, allowed_max = (i.value->>'allowed_max')::numeric
    from jsonb_array_elements(coalesce(p_catalog, '[]'::jsonb)) i
   where (jsonb_typeof(i.value->'allowed_min') = 'number' or jsonb_typeof(i.value->'allowed_max') = 'number')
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
  perform update_pack_unranged(p_workspace, p_install, p_by, p_install_row, p_ops);
  -- An entry that is inserted or replaced takes the range its new version suggests, none when it suggests none.
  update catalog_metrics c set allowed_min = case when jsonb_typeof(i.value->'allowed_min') = 'number' then (i.value->>'allowed_min')::numeric end,
                               allowed_max = case when jsonb_typeof(i.value->'allowed_max') = 'number' then (i.value->>'allowed_max')::numeric end
    from jsonb_array_elements(coalesce(p_ops->'catalog'->'insert', '[]'::jsonb) || coalesce(p_ops->'catalog'->'replace', '[]'::jsonb)) i
   where c.workspace_id = p_workspace and c.pack_install_id = p_install and c.pack_key = i.value->>'key';
end;
$function$;

revoke all on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.update_pack(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.update_pack(uuid, bigint, text, jsonb, jsonb) to service_role;
-- Only the wrappers above run the steps they wrap: nothing else may skip a step.
revoke all on function public.install_pack_unranged(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.update_pack_unranged(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated, service_role;
