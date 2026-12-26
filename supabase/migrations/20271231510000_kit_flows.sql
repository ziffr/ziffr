-- Flows beside a Partner Kit (GLOSSARY: Partner Kit, Kit Offer; spec 0005 partner kits): n8n workflows sent with an offer or
-- kept in the Partner Library, and what a repository's release job reported as installed in the client's own n8n. Ziffr
-- never holds the n8n key; of what is installed it keeps only the workflow's id and a hash. Flows were checked by the app
-- before they are written. Service role only. Additive.

-- [{"file": "name.json", "text": "...", "hash": "<sha-256 of what is installed>"}]
alter table kit_offers add column flows jsonb check (jsonb_typeof(flows) = 'array' and octet_length(flows::text) <= 4194304);
alter table partner_kit_versions add column flows jsonb check (jsonb_typeof(flows) = 'array' and octet_length(flows::text) <= 4194304);

-- An offer that was declined or taken back, by whatever path, keeps no flow.
create function kit_offer_drops_flows() returns trigger language plpgsql set search_path = public as $$
begin
  if new.state in ('declined', 'withdrawn') then
    new.flows := null;
  end if;
  return new;
end $$;
create trigger kit_offer_drops_flows before update on kit_offers for each row execute function kit_offer_drops_flows();

create table kit_flow_installs (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  pack_id text not null check (char_length(pack_id) between 3 and 100),
  file text not null check (char_length(file) between 6 and 100),
  version text not null check (char_length(version) between 5 and 20),
  -- Both null when the job left a workflow alone that it had never installed.
  workflow_id text check (workflow_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  hash text check (hash ~ '^[a-f0-9]{64}$'),
  result text not null check (result in ('installed', 'updated', 'unchanged', 'changed', 'switched_on')),
  reported_at timestamptz not null default now(),
  primary key (workspace_id, pack_id, file)
);

alter table kit_flow_installs enable row level security;
revoke all on table kit_flow_installs from public, anon, authenticated;
select attach_demo_guard('kit_flow_installs');
create trigger practice_refuses before insert or update on kit_flow_installs for each row execute function practice_refuses();
insert into demo_closed_tables (table_name, reason) values ('kit_flow_installs', 'The demo takes no kit offers (spec 0005).')
on conflict (table_name) do nothing;

-- The two writes of an offer by key and of a library version take the flows in the same step as the row.
drop function offer_kit_by_key(uuid, bigint, text, text, text, text, int, int);
create function offer_kit_by_key(
  p_workspace uuid, p_key bigint, p_pack text, p_name text, p_version text, p_file text, p_max_open int, p_max_day int,
  p_flows jsonb default null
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
  insert into kit_offers (workspace_id, access_key_id, pack_id, name, version, file, flows)
    values (p_workspace, p_key, p_pack, p_name, p_version, p_file, p_flows) returning * into made;
  return to_jsonb(made) - 'file' - 'flows';
end $$;

revoke all on function offer_kit_by_key(uuid, bigint, text, text, text, text, int, int, jsonb) from public, anon, authenticated;
grant execute on function offer_kit_by_key(uuid, bigint, text, text, text, text, int, int, jsonb) to service_role;

drop function partner_kit_add(uuid, text, text, text, text, text, int, int, bigint);
create function partner_kit_add(p_workspace uuid, p_pack text, p_name text, p_version text, p_file text, p_person text, p_max_kits int, p_max_versions int, p_max_bytes bigint,
  p_flows jsonb default null)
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
  if (select coalesce(sum(octet_length(file) + coalesce(octet_length(flows::text), 0)), 0) from partner_kit_versions where workspace_id = p_workspace) + octet_length(p_file) + coalesce(octet_length(p_flows::text), 0) > p_max_bytes then
    return jsonb_build_object('refused', 'bytes');
  end if;
  if kit is null then
    insert into partner_kits (workspace_id, pack_id, name) values (p_workspace, p_pack, p_name) returning id into kit;
  else
    update partner_kits set name = p_name where id = kit;
  end if;
  insert into partner_kit_versions (kit_id, workspace_id, version, file, added_by, flows) values (kit, p_workspace, p_version, p_file, p_person, p_flows);
  return jsonb_build_object('kit', kit);
end $$;

revoke all on function partner_kit_add(uuid, text, text, text, text, text, int, int, bigint, jsonb) from public, anon, authenticated;
grant execute on function partner_kit_add(uuid, text, text, text, text, text, int, int, bigint, jsonb) to service_role;
