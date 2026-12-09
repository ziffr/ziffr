-- The Showcase flag (spec 0098, ticket "the Showcase flag and Offers inside a Showcase", #2388; GLOSSARY: Showcase Workspace).
-- A Showcase Workspace is an ordinary Workspace marked with `workspaces.showcase_id` (20270608090000). The Installation Admin
-- who runs the Runner is the real Owner of each, so the same refusals a Practice Workspace has hold for it, in the database:
-- no invitation, Contact, View Link, Webhook, Slack, Telegram, Teams or WhatsApp connection, no email counted as sent, and
-- no Deliveries (the Outbox holds them, already so since the Runner). Unlike a Practice Workspace it has no allowance at all:
-- practice_allows answers false for a Workspace with no practice_for, so every row of those tables is refused.
-- Add-only. No demo row is touched, so `ziffr.demo_seed` is not set.

-- 1. The refusing trigger: the same function, now for a Showcase Workspace too. Everything else of it is as in
-- 20270208110000_practice_allowances (a connection may still be ended, a row may not move in or out unasked).
create or replace function practice_refuses() returns trigger language plpgsql security definer set search_path = public as $$
declare
  was jsonb;
  becomes jsonb;
begin
  if tg_op = 'UPDATE' then
    was := to_jsonb(old);
    becomes := to_jsonb(new);
    if tg_table_name = 'slack_installations' and was->>'revoked_at' is null and becomes->>'revoked_at' is not null
      and becomes - 'revoked_at' = was - 'revoked_at' then return new; end if;
    if tg_table_name = 'telegram_workspaces' and was->>'enabled' = 'true' and becomes->>'enabled' = 'false'
      and becomes - array['enabled', 'changed_by', 'changed_at'] = was - array['enabled', 'changed_by', 'changed_at'] then return new; end if;
    if (was->>'workspace_id') is distinct from (becomes->>'workspace_id')
      and (is_practice_workspace((was->>'workspace_id')::uuid) or is_showcase_workspace((was->>'workspace_id')::uuid)) then
      raise exception using errcode = 'ZF4P2', message = 'practice_refused:' || tg_table_name;
    end if;
  end if;
  if (is_practice_workspace(new.workspace_id) or is_showcase_workspace(new.workspace_id)) and not practice_allows(tg_table_name, to_jsonb(new)) then
    raise exception using errcode = 'ZF4P2', message = 'practice_refused:' || tg_table_name;
  end if;
  return new;
end $$;

-- 2. Nobody else gets in: a Showcase Workspace's members are the Runner's admin (its Owner) and the made-up people of that
-- Workspace (never as Owner). The Runner is the only writer of members; this stops anyone else adding a real person to it
-- (a made-up person already belongs to no other Workspace, by practice_members above). Only a made-up person of this
-- Workspace, or a person who is already an Installation Admin, can be a member; nobody else.
create function showcase_members() returns trigger language plpgsql security definer set search_path = public as $$
declare
  made_up uuid;
begin
  if not is_showcase_workspace(new.workspace_id) then return new; end if;
  select made_up_in into made_up from profiles where id = new.user_id;
  if made_up is not null then
    if made_up is distinct from new.workspace_id or new.role = 'owner' then
      raise exception using errcode = 'ZF4P2', message = 'practice_refused:memberships';
    end if;
    return new;
  end if;
  if not exists (select 1 from installation_admins a where a.person_id = new.user_id) then
    raise exception using errcode = 'ZF4P2', message = 'practice_refused:memberships';
  end if;
  return new;
end $$;
create trigger showcase_members before insert or update on memberships for each row execute function showcase_members();

-- 3. An Offer stays inside one Showcase: between two Workspaces with the same Showcase mark, or between two with none. A
-- Showcase Workspace's Offers never go to or come from a Workspace outside its Showcase (one that happens to sit in the
-- Showcase's Organisation included). The rest is the current body (20270422110000_offers_accepting_and_audit).
create or replace function offers_check_new() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_src_org uuid;
  v_tgt_org uuid;
  v_src_show text;
  v_tgt_show text;
  v_metric_ws uuid;
  v_accepts boolean;
begin
  if new.source_workspace_id = 'd3e00000-0000-4000-8000-000000000001'::uuid
    or new.target_workspace_id = 'd3e00000-0000-4000-8000-000000000001'::uuid then
    raise exception 'The demo takes no part in an Offer' using errcode = 'ZF490';
  end if;
  select organisation_id, showcase_id into v_src_org, v_src_show from workspaces where id = new.source_workspace_id;
  select organisation_id, showcase_id into v_tgt_org, v_tgt_show from workspaces where id = new.target_workspace_id;
  if v_src_org is null or v_src_org is distinct from v_tgt_org then
    raise exception 'An Offer stays inside one Organisation' using errcode = 'ZF490';
  end if;
  if v_src_show is distinct from v_tgt_show then
    raise exception 'An Offer stays inside one Showcase' using errcode = 'ZF490';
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

-- 4. A Workspace of a Showcase's Organisation carries the Showcase's mark, and a marked Workspace sits only in that
-- Organisation: no ordinary Workspace is moved into a Showcase to take part, and none is moved out of the mark.
create function showcase_workspace_org() returns trigger language plpgsql security definer set search_path = public as $$
declare
  org_show text;
begin
  if new.organisation_id is not null then select showcase_id into org_show from organisations where id = new.organisation_id; end if;
  if (new.showcase_id is not null or org_show is not null) and new.showcase_id is distinct from org_show then
    raise exception using errcode = 'ZF4S0', message = 'showcase_mark_is_fixed';
  end if;
  return new;
end $$;
create trigger showcase_workspace_org before insert or update of organisation_id on workspaces for each row execute function showcase_workspace_org();

revoke execute on function showcase_members(), showcase_workspace_org() from public, anon, authenticated;
