-- Widgets in a Pack (spec 0073, ticket #1427; GLOSSARY: Pack, Widget Template): a Pack may bring Widget Templates. The
-- steps that install and update a Pack write every template with the kind's name as its view and no size, which is all
-- a Dashboard, Deck or Workflow Template needs. A Widget Template is drawn with a view of its own and has a size, so
-- these are set here, for the Widget Templates of this install and no others.
--
-- As for Totals (20270207200000): the functions as they are keep their steps under another name, and the wrappers below
-- run them, then set the columns, in the same transaction and under the same lock.
alter function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) rename to install_pack_unsized;
alter function public.update_pack(uuid, bigint, text, jsonb, jsonb) rename to update_pack_unsized;

create or replace function public.install_pack(
  p_workspace uuid, p_by text, p_install jsonb, p_catalog jsonb, p_templates jsonb, p_designs jsonb, p_themes jsonb
) returns bigint
 language plpgsql security definer set search_path to 'public'
as $function$
declare
  install_id bigint;
begin
  install_id := install_pack_unsized(p_workspace, p_by, p_install, p_catalog, p_templates, p_designs, p_themes);
  update team_templates t set view = i.value->>'view', w = (i.value->>'w')::int, h = (i.value->>'h')::int
    from jsonb_array_elements(coalesce(p_templates, '[]'::jsonb)) i
   where i.value->>'kind' = 'widget' and t.kind = 'widget' and t.workspace_id = p_workspace and t.pack_install_id = install_id and t.pack_key = i.value->>'key';
  return install_id;
end;
$function$;

create or replace function public.update_pack(p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
 returns void
 language plpgsql security definer set search_path to 'public'
as $function$
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform update_pack_unsized(p_workspace, p_install, p_by, p_install_row, p_ops);
  -- Only what this update inserted or replaced: a Widget Template with a newer version only offered keeps its own.
  update team_templates t set view = i.value->>'view', w = (i.value->>'w')::int, h = (i.value->>'h')::int
    from jsonb_array_elements(coalesce(p_ops->'templates'->'insert', '[]'::jsonb) || coalesce(p_ops->'templates'->'replace', '[]'::jsonb)) i
   where i.value->>'kind' = 'widget' and t.kind = 'widget' and t.workspace_id = p_workspace and t.pack_install_id = p_install and t.pack_key = i.value->>'key';
end;
$function$;

revoke all on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.update_pack(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.install_pack(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.update_pack(uuid, bigint, text, jsonb, jsonb) to service_role;
-- Only the wrappers above run the steps they wrap: nothing else may skip a step.
revoke all on function public.install_pack_unsized(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke all on function public.update_pack_unsized(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated, service_role;
