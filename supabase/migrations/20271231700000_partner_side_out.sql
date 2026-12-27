-- Partner management moved out of the open app. What a customer's Workspace needs stays: kit offers sent with an Access Key of the
-- scope kits:offer, the flows beside them and what a release job reported as installed, and the Partner Code of an Organisation.
-- Everything only the partner's side used is dropped here. Migrations before this one stay as they are.
set local ziffr.demo_seed = 'on';

-- Offers that came from a Kit Connection go with the connection; every offer left was sent with a key.
delete from kit_offers where connection_id is not null;
alter table kit_offers drop constraint kit_offers_one_sender;
drop index kit_offers_one_open;
drop index kit_offers_connection;
alter table kit_offers drop column connection_id;
alter table kit_offers drop column item_names;
alter table kit_offers alter column access_key_id set not null;

-- That a Starter Kit ever came from a partner stays (from_partner): a repository's key never takes such a kit over.
update pack_installs set from_partner = true where kit_connection_id is not null;

-- An offer updates only what was brought in as a file, never what a partner installed (uninstall it first).
create or replace function update_pack_from_repository(p_workspace uuid, p_install bigint, p_by text, p_install_row jsonb, p_ops jsonb)
  returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('ziffr-pack-install:' || p_workspace::text));
  perform 1 from pack_installs where id = p_install and workspace_id = p_workspace and source = 'upload' and not from_partner for update;
  if not found then raise exception 'Not installed from a file.' using errcode = 'ZF4K1'; end if;
  return update_pack_with_looks(p_workspace, p_install, p_by, p_install_row, p_ops);
end $$;

drop function install_pack_from_kit(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, jsonb, jsonb);
drop function update_pack_from_kit(uuid, uuid, bigint, text, jsonb, jsonb);
drop trigger pack_install_leaves_kit_connection on pack_installs;
drop function pack_install_leaves_kit_connection();
alter table pack_installs drop column kit_connection_id;

drop function partner_kit_add(uuid, text, text, text, text, text, int, int, bigint, jsonb);
drop function partner_kit_remove(uuid, uuid);
drop function partner_remote_call_take(uuid, int);
drop table partner_remote_calls;
drop table partner_remote_clients;
drop table partner_kit_versions;
drop table partner_kits;
drop table kit_connections;
drop table kit_codes;
drop table organisation_partner_leads;

delete from demo_closed_tables where table_name in
  ('kit_codes', 'kit_connections', 'partner_kits', 'partner_kit_versions', 'partner_remote_clients', 'partner_remote_calls');
delete from person_references where table_name in ('kit_connections', 'partner_kit_versions', 'partner_remote_clients');

-- The made-up fill of a kit: its marks on targets, comments and Workspaces. What it wrote stays as ordinary content.
-- A source in another Workspace feeds a calculation again as before (20271213090200_held_sending_review_fixes.sql).
create or replace function write_calculated_values(p_metric int, p_workspace uuid, p_rows jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare m metrics%rowtype; n int := 0;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' then return 0; end if;
  -- Offers first (as a withdrawal does), then the Metric.
  perform 1 from offers o where o.target_workspace_id = p_workspace for share;
  select * into m from metrics where id = p_metric and workspace_id = p_workspace for update;
  if not found or not m.uses_offered_inputs or m.formula is null or m.archived_at is not null or m.calculation_stopped_at is not null then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if not exists (select 1 from workspaces w where w.id = p_workspace and w.accepts_offers
       and w.id <> 'd3e00000-0000-4000-8000-000000000001' and w.practice_for is null and w.trial_ends_at is null) then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if not exists (select 1 from installation_settings s where s.name = 'ZIFFR_OFFERS' and lower(trim(s.value)) in ('true', '1', 'yes')) then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if jsonb_typeof(m.offered_inputs) is distinct from 'array' or jsonb_array_length(m.offered_inputs) = 0 then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  if exists (select 1 from (select distinct e->>'metric' as mid from jsonb_array_elements(m.offered_inputs) e) d
      where m.formula ~ ('\{offered:' || d.mid || '\}')
        and not exists (
          select 1 from jsonb_array_elements(m.offered_inputs) e
            join offers o on o.id::text = e->>'offer'
            join metrics sm on sm.id = o.metric_id and sm.workspace_id = o.source_workspace_id and sm.archived_at is null
            join workspaces sw on sw.id = o.source_workspace_id and sw.id <> 'd3e00000-0000-4000-8000-000000000001' and sw.practice_for is null and sw.trial_ends_at is null and not sw.hold_sending
           where e->>'metric' = d.mid and o.target_workspace_id = p_workspace and o.metric_id = d.mid::int
             and o.withdrawn_at is null and o.allow_calculations and o.created_by is not null)) then update metrics set calculation_queued_at = null where id = p_metric; return 0; end if;
  perform set_config('ziffr.calculated_write', 'on', true);
  insert into observations (id, metric_id, period_start, value, value_sealed, submitter_id, source, workspace_id)
    select (r->>'id')::bigint, p_metric, (r->>'period')::date, (r->>'value')::numeric, r->>'value_sealed', null, 'calculated', p_workspace
      from jsonb_array_elements(p_rows) r
     where (select max(o.id) from observations o where o.metric_id = p_metric and o.period_start = (r->>'period')::date) is not distinct from (r->>'prev')::bigint;
  get diagnostics n = row_count;
  perform set_config('ziffr.calculated_write', 'off', true);
  update metrics set calculation_queued_at = null where id = p_metric;
  return n;
end;
$$;
drop function fill_demo_targets(int, uuid, jsonb);
drop trigger thread_messages_keep_made_up_action on thread_messages;
drop function thread_messages_keep_made_up_action();
drop trigger series_values_made_up_follows_value on series_values;
drop function series_values_made_up_follows_value();
-- A filled Workspace was held by its mark alone. It gets the ordinary hold, with no testers, before the mark goes, so
-- nothing about made-up numbers is sent; its made-up targets and comments are removed, as they could no longer be told apart.
-- Made-up values keep their own mark, and what a person changed or replied to had already lost it.
-- A Practice or Showcase Workspace sends nothing anyway and cannot turn a hold off, so it gets none.
update workspaces set hold_sending = true, hold_testers = '{}' where kit_demo_data_at is not null and practice_for is null and showcase_id is null;
-- Frozen copies of made-up numbers said so by a mark that goes now: their links are revoked and the Snapshots removed, with
-- the links to those (on delete cascade).
update view_links set revoked_at = coalesce(revoked_at, now()) where frozen->>'demoData' = 'true';
delete from dashboard_snapshots where frozen->>'demoData' = 'true';
-- Retention now refuses a span with made-up values. A Condensed Value made before, whose originals are not deleted yet,
-- would let them be deleted and pass as real later, so it goes.
delete from condensed_values c where exists (select 1 from observations o
  where o.metric_id = c.metric_id and o.made_up and o.period_start between c.period_start and c.period_end);
delete from actions where made_up;
delete from series_values where made_up;
alter table actions drop column made_up;
alter table series_values drop column made_up;
alter table workspaces drop column kit_demo_data_at;

-- Two Access Key scopes are gone. A key that had nothing else is revoked.
update access_keys set revoked_at = coalesce(revoked_at, now())
  where scopes && array['partner-kits:read', 'partner-kits:send'] and scopes <@ array['partner-kits:read', 'partner-kits:send'];
update access_keys set scopes = array_remove(array_remove(scopes, 'partner-kits:read'), 'partner-kits:send')
  where scopes && array['partner-kits:read', 'partner-kits:send'];

-- The feature key of the partner's edition is gone; what was set for it counts for nothing.
delete from feature_access_sizes where key = 'partner_edition';
delete from feature_access_overrides where key = 'partner_edition';
delete from feature_access_organisation_overrides where key = 'partner_edition';
