-- Ratings in Metric Catalog entries (specs 0122, 0140; GLOSSARY: Rating, Scale, Metric Catalog, Pack): an entry a Pack
-- brings may be a Rating with its Scale, under the same checks as a Metric (20270810090000). An entry that says nothing
-- is a Number with no Scale, so it keeps its stored form and its hash. No demo row is touched.
alter table catalog_metrics add column kind text not null default 'number' check (kind in ('number', 'rating'));
alter table catalog_metrics add column scale jsonb
  check (scale is null or (jsonb_typeof(scale) = 'array' and jsonb_array_length(scale) between 2 and 12 and length(scale::text) <= 1024));
alter table catalog_metrics add constraint catalog_metrics_scale_iff_rating check ((kind = 'rating') = (scale is not null));

-- Installing and updating write both in the same transaction and under the same lock as the steps they wrap, as for hidden
-- from lists (20271265000000): the functions as they are keep their steps under another name.
alter function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) rename to install_pack_unrated;
alter function public.update_pack(uuid, bigint, text, jsonb, jsonb) rename to update_pack_unrated;

create or replace function public.install_pack(
  p_workspace uuid, p_by text, p_install jsonb, p_catalog jsonb, p_templates jsonb, p_designs jsonb, p_themes jsonb
) returns bigint
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  install_id bigint;
begin
  install_id := install_pack_unrated(p_workspace, p_by, p_install, p_catalog, p_templates, p_designs, p_themes);
  update catalog_metrics c set kind = 'rating', scale = i.value->'scale'
    from jsonb_array_elements(coalesce(p_catalog, '[]'::jsonb)) i
   where i.value->>'kind' = 'rating' and c.workspace_id = p_workspace and c.pack_install_id = install_id and c.pack_key = i.value->>'key';
  return install_id;
end;
$function$;

create or replace function public.update_pack(p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
 returns void
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform update_pack_unrated(p_workspace, p_install, p_by, p_install_row, p_ops);
  -- An entry that is inserted or replaced takes the kind of its new version, a Number when it says nothing.
  update catalog_metrics c set kind = case when i.value->>'kind' = 'rating' then 'rating' else 'number' end,
      scale = case when i.value->>'kind' = 'rating' then i.value->'scale' end
    from jsonb_array_elements(coalesce(p_ops->'catalog'->'insert', '[]'::jsonb) || coalesce(p_ops->'catalog'->'replace', '[]'::jsonb)) i
   where c.workspace_id = p_workspace and c.pack_install_id = p_install and c.pack_key = i.value->>'key';
end;
$function$;

revoke all on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.update_pack(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.update_pack(uuid, bigint, text, jsonb, jsonb) to service_role;
-- Only the wrappers above run the steps they wrap: nothing else may skip a step.
revoke all on function public.install_pack_unrated(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.update_pack_unrated(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated, service_role;
