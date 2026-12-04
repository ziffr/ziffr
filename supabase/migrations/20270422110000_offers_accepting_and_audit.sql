-- Accepts Offers, two gaps closed (spec 0088 ticket 3, #1992; GLOSSARY: Accepts Offers, Offer). Add-only: replaces the two
-- functions of 20270420100000 and 20270422100000.
--
-- 1. An Offer can only be made to a Workspace that accepts them. The insert trigger read no setting before, so a row made
--    while the switch was off (or racing its switching off) would stay live and come back to life when the switch went on.
--    The target row is read FOR SHARE: that waits for the lock set_accepts_offers holds while it switches, so an Offer made
--    during a switch-off is either refused or is seen, and ended, by the switch.
-- 2. The switch and its Audit Log entry are one transaction. The entry is written here, so the switch cannot change
--    without it. It holds a count and two words, nothing a person typed, so it is stored as plain details (the log reads
--    plain details as they are). The acting person is passed by the core, which has opened their name.

create or replace function offers_check_new() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_src_org uuid;
  v_tgt_org uuid;
  v_metric_ws uuid;
  v_accepts boolean;
begin
  if new.source_workspace_id = 'd3e00000-0000-4000-8000-000000000001'::uuid
    or new.target_workspace_id = 'd3e00000-0000-4000-8000-000000000001'::uuid then
    raise exception 'The demo takes no part in an Offer' using errcode = 'ZF490';
  end if;
  select organisation_id into v_src_org from workspaces where id = new.source_workspace_id;
  select organisation_id into v_tgt_org from workspaces where id = new.target_workspace_id;
  if v_src_org is null or v_src_org is distinct from v_tgt_org then
    raise exception 'An Offer stays inside one Organisation' using errcode = 'ZF490';
  end if;
  select workspace_id into v_metric_ws from metrics where id = new.metric_id;
  if v_metric_ws is distinct from new.source_workspace_id then
    raise exception 'The Metric is not the source Workspace''s' using errcode = 'ZF491';
  end if;
  select accepts_offers into v_accepts from workspaces where id = new.target_workspace_id for share;
  if v_accepts is distinct from true then
    raise exception 'This Workspace does not accept Offers' using errcode = 'ZF490';
  end if;
  return new;
end $$;
revoke execute on function offers_check_new() from public, anon, authenticated;

drop function set_accepts_offers(uuid, boolean);
create function set_accepts_offers(p_workspace uuid, p_on boolean, p_by text, p_by_name text) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_now boolean;
  v_ended integer := 0;
begin
  if p_on is null then raise exception 'Switch Accepts Offers on or off'; end if;
  select accepts_offers into v_now from workspaces where id = p_workspace for update;
  if not found then raise exception 'No such Workspace'; end if;
  if v_now = p_on then return null; end if;
  update workspaces set accepts_offers = p_on where id = p_workspace;
  if not p_on then
    update offers set withdrawn_at = now() where target_workspace_id = p_workspace and withdrawn_at is null;
    get diagnostics v_ended = row_count;
  end if;
  -- The demo is never recorded (its people are made up); it cannot accept Offers, so it never gets here.
  insert into audit_events (workspace_id, actor_id, actor_name, kind, object_type, object_id, details)
  values (p_workspace, left(p_by, 64), coalesce(nullif(left(trim(p_by_name), 120), ''), 'Someone'), 'workspace.accepts_offers_changed',
    'workspace', p_workspace::text, jsonb_build_object('to', case when p_on then 'on' else 'off' end, 'ended', v_ended));
  return v_ended;
end $$;
revoke all on function set_accepts_offers(uuid, boolean, text, text) from public, anon, authenticated;
grant execute on function set_accepts_offers(uuid, boolean, text, text) to service_role;
