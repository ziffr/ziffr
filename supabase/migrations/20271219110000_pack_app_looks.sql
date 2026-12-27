-- App Looks that a Starter Kit brings (spec 0121, ticket #3230; GLOSSARY: App Look, Pack). Installing adds them to the
-- Workspace's saved looks and applies none. Each keeps which install it came from, so updating and uninstalling can find
-- it: `pack_from` is its name in the Starter Kit, `pack_as` the name it was saved under, `pack_hash` what was installed.
-- The install, update and uninstall steps gain their look part by wrapping the existing functions, so each stays one
-- transaction and nothing that calls the existing ones changes. All three run for the service role only.
-- A number for each look, so a Starter Kit is made from picks by number like every other thing (export, Pack Draft).
alter table app_looks add column num bigint generated always as identity;

alter table app_looks add column pack_install_id bigint references pack_installs (id) on delete set null,
  add column pack_key text check (length(pack_key) <= 100),
  add column pack_hash text check (length(pack_hash) <= 100),
  add column pack_from text check (length(pack_from) <= 60),
  add column pack_as text check (length(pack_as) <= 60);
create index on app_looks (pack_install_id) where pack_install_id is not null;

-- A name no other saved look of the Workspace has: a taken one gets a number, as when a person adds a look.
create function app_look_free_name(p_workspace uuid, p_name text, p_but uuid) returns text
  language plpgsql security definer set search_path = public as $$
declare
  free text := p_name;
  n int := 2;
begin
  while exists (select 1 from app_looks where workspace_id = p_workspace and name = free and id is distinct from p_but) loop
    free := rtrim(left(p_name, 56)) || ' ' || n;
    n := n + 1;
  end loop;
  return free;
end $$;

-- Saves the looks of one install, in their order, while there is room (20 per Workspace). Returns the keys that did not
-- fit; those are taken off the install's item keys, so a later update offers them again.
create function pack_add_looks(p_workspace uuid, p_install bigint, p_looks jsonb) returns text[]
  language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  saved text;
  full_keys text[] := '{}';
begin
  perform 1 from workspaces where id = p_workspace for no key update;
  for item in select * from jsonb_array_elements(coalesce(p_looks, '[]'::jsonb)) loop
    if (select count(*) from app_looks where workspace_id = p_workspace) >= 20 then
      full_keys := full_keys || (item->>'key');
      continue;
    end if;
    saved := app_look_free_name(p_workspace, item->>'name', null);
    insert into app_looks (workspace_id, name, look, pack_install_id, pack_key, pack_hash, pack_from, pack_as, created_at)
      -- The list is ordered by when a look was made: the clock, so the looks of one install keep their order.
      values (p_workspace, saved, item->'look', p_install, item->>'key', item->>'hash', item->>'name', saved, clock_timestamp());
  end loop;
  if cardinality(full_keys) > 0 then
    update pack_installs set item_keys = array(select k from unnest(item_keys) k where k <> all (full_keys))
     where id = p_install and workspace_id = p_workspace;
  end if;
  return full_keys;
end $$;

create function install_pack_with_looks(
  p_workspace uuid, p_by text, p_install jsonb, p_catalog jsonb, p_templates jsonb, p_designs jsonb, p_themes jsonb, p_looks jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  install_id bigint;
begin
  install_id := install_pack(p_workspace, p_by, p_install, p_catalog, p_templates, p_designs, p_themes);
  return jsonb_build_object('id', install_id, 'full', to_jsonb(pack_add_looks(p_workspace, install_id, p_looks)));
end $$;

-- A look the step replaces or deletes must be as the core read it (p_guard: entries of table "looks").
create function pack_guard_looks(p_workspace uuid, p_guard jsonb) returns void
  language plpgsql security definer set search_path = public as $$
begin
  perform 1 from app_looks where workspace_id = p_workspace order by id for update;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_guard, '[]')) g
     where g->>'table' = 'looks' and not exists (select 1 from app_looks l where l.workspace_id = p_workspace
       and l.id = (g->>'id')::uuid and l.name = g->>'name' and l.look = g->'look' and l.applied = (g->>'applied')::boolean)
  ) then
    raise exception 'Changed meanwhile.' using errcode = 'serialization_failure';
  end if;
end $$;

create function update_pack_with_looks(p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
  returns jsonb language plpgsql security definer set search_path = public as $$
declare
  item jsonb;
  saved text;
  full_keys text[];
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform pack_guard_looks(p_workspace, p_ops->'guard');
  perform update_pack(p_workspace, p_install, p_by, p_install_row, p_ops);
  delete from app_looks where workspace_id = p_workspace and pack_install_id = p_install and not applied
    and id in (select (jsonb_array_elements_text(coalesce(p_ops->'looks'->'delete', '[]')))::uuid);
  update app_looks set pack_install_id = null, pack_key = null, pack_hash = null, pack_from = null, pack_as = null
   where workspace_id = p_workspace and pack_install_id = p_install
     and id in (select (jsonb_array_elements_text(coalesce(p_ops->'looks'->'unmark', '[]')))::uuid);
  for item in select * from jsonb_array_elements(coalesce(p_ops->'looks'->'replace', '[]')) loop
    saved := app_look_free_name(p_workspace, item->>'name', (item->>'id')::uuid);
    update app_looks set name = saved, look = item->'look', pack_hash = item->>'hash', pack_from = item->>'name', pack_as = saved
     where id = (item->>'id')::uuid and workspace_id = p_workspace and pack_install_id = p_install and not applied;
  end loop;
  full_keys := pack_add_looks(p_workspace, p_install, p_ops->'looks'->'insert');
  return jsonb_build_object('full', to_jsonb(full_keys));
end $$;

-- Uninstalling removes the listed looks except one that is applied; every other look of the install stays, unmarked.
create function uninstall_pack_with_looks(p_workspace uuid, p_install bigint, p_delete jsonb)
  returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform pack_guard_looks(p_workspace, p_delete->'guard');
  delete from app_looks where workspace_id = p_workspace and pack_install_id = p_install and not applied
    and id in (select (jsonb_array_elements_text(coalesce(p_delete->'looks', '[]')))::uuid);
  update app_looks set pack_install_id = null, pack_key = null, pack_hash = null, pack_from = null, pack_as = null
   where workspace_id = p_workspace and pack_install_id = p_install;
  perform uninstall_pack(p_workspace, p_install, p_delete);
end $$;

revoke all on function app_look_free_name(uuid, text, uuid) from public, anon, authenticated, service_role;
revoke all on function pack_add_looks(uuid, bigint, jsonb) from public, anon, authenticated, service_role;
revoke all on function pack_guard_looks(uuid, jsonb) from public, anon, authenticated, service_role;
revoke all on function install_pack_with_looks(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function update_pack_with_looks(uuid, bigint, text, jsonb, jsonb) from public, anon, authenticated;
revoke all on function uninstall_pack_with_looks(uuid, bigint, jsonb) from public, anon, authenticated;
grant execute on function install_pack_with_looks(uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb) to service_role;
grant execute on function update_pack_with_looks(uuid, bigint, text, jsonb, jsonb) to service_role;
grant execute on function uninstall_pack_with_looks(uuid, bigint, jsonb) to service_role;
