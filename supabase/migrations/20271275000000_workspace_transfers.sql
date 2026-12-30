-- Workspace Transfer (GLOSSARY: Workspace Transfer; spec 0114, issue 3969): a Workspace Owner offers the Workspace to another
-- Organisation, named by one of its Admins' address, and one of that Organisation's Admins accepts or declines. Two yeses, and
-- the database still refuses every other change of a Workspace's Organisation.

-- 1. The offers. to_email is kept only while the offer waits: it is a person's address, and an answered offer needs it no more.
create table workspace_transfers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  from_organisation_id uuid not null references organisations(id) on delete cascade,
  offered_by text not null,
  to_email text check (to_email is null or (char_length(to_email) between 3 and 320 and to_email = lower(to_email))),
  state text not null default 'waiting' check (state in ('waiting', 'accepted', 'declined', 'withdrawn')),
  to_organisation_id uuid references organisations(id) on delete set null,
  answered_by text,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  -- A hash of the address, kept a day after the offer so mail to one address can be limited, and whether the offer's mail was
  -- within that limit. Service role only.
  to_hash text check (to_hash is null or char_length(to_hash) = 64),
  mailed boolean not null default false,
  expires_at timestamptz not null,
  check ((state = 'waiting') = (to_email is not null))
);
create unique index workspace_transfers_one_waiting on workspace_transfers (workspace_id) where state = 'waiting';
create index on workspace_transfers (to_email) where state = 'waiting';
create index on workspace_transfers (workspace_id, created_at);
create index on workspace_transfers (offered_by, created_at);
create index on workspace_transfers (to_hash, created_at) where to_hash is not null;
alter table workspace_transfers enable row level security;
revoke all on table workspace_transfers from public, anon, authenticated;

insert into person_references (table_name, column_name, treatment, erasing) values
  ('workspace_transfers', 'offered_by', 'kept', null),
  ('workspace_transfers', 'answered_by', 'kept', null),
  -- Held only while the offer waits; erasing the person at that address ends the offer (trigger below).
  ('workspace_transfers', 'to_email', 'erased', 'statement')
on conflict do nothing;
insert into demo_closed_tables (table_name, reason) values
  ('workspace_transfers', 'The demo Workspace is never moved to another Organisation.')
on conflict (table_name) do nothing;
select attach_demo_guard('workspace_transfers');

create function workspace_transfer_address_erased() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update workspace_transfers set state = 'withdrawn', answered_at = now(), to_email = null
    where state = 'waiting' and to_email = lower(old.email);
  update workspace_transfers set to_hash = null where to_hash = encode(sha256(convert_to(lower(old.email), 'UTF8')), 'hex');
  return null;
end $$;
revoke execute on function workspace_transfer_address_erased() from public, anon, authenticated;
create trigger workspace_transfer_address_erased after update on profiles
  for each row when (new.erased_at is not null and old.erased_at is null and old.email is not null)
  execute function workspace_transfer_address_erased();

-- An offer is only as good as the person who made it: it ends when they stop being an Owner there, or are blocked in the
-- Organisation the Workspace is in. Both end it here, whatever wrote the change.
create function workspace_transfer_owner_left() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.role = 'owner' and new.user_id = old.user_id and new.workspace_id = old.workspace_id then return null; end if;
  update workspace_transfers set state = 'withdrawn', answered_at = now(), to_email = null
    where state = 'waiting' and workspace_id = old.workspace_id and offered_by = old.user_id;
  return null;
end $$;
revoke execute on function workspace_transfer_owner_left() from public, anon, authenticated;
create trigger workspace_transfer_owner_left after update or delete on memberships
  for each row when (old.role = 'owner') execute function workspace_transfer_owner_left();

create function workspace_transfer_offerer_blocked() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update workspace_transfers set state = 'withdrawn', answered_at = now(), to_email = null
    where state = 'waiting' and from_organisation_id = new.organisation_id and offered_by = new.person_id;
  return null;
end $$;
revoke execute on function workspace_transfer_offerer_blocked() from public, anon, authenticated;
create trigger workspace_transfer_offerer_blocked after insert on organisation_blocks
  for each row execute function workspace_transfer_offerer_blocked();

-- 2. The link stays fixed, except inside accept_workspace_transfer, which names the one Workspace it moves for its own transaction.
create or replace function workspace_organisation_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.organisation_id is distinct from old.organisation_id
     and coalesce(current_setting('ziffr.workspace_transfer', true), '') <> old.id::text then
    raise exception 'A Workspace never moves to another Organisation.' using errcode = 'ZF0O1';
  end if;
  return new;
end $$;

-- What an Organisation's four allowances are used by, for the check of a move. A paying Organisation's Trial Workspaces become
-- ordinary ones when its plan is next settled, so they count as that already: done and undone again in a subtransaction.
create function workspace_transfer_counts(p_org uuid) returns int[]
language plpgsql volatile security definer set search_path = public as $$
declare v int[];
begin
  begin
    if organisation_is_paying(p_org) then
      perform set_config('ziffr.paid_conversion', 'on', true);
      update workspaces set trial_ends_at = null
        where organisation_id = p_org and id <> 'd3e00000-0000-4000-8000-000000000001'::uuid and practice_for is null
          and trial_ends_at is not null and closed_because is null and deleting_at is null;
    end if;
    v := array[organisation_workspace_count(p_org), organisation_people_count(p_org),
      organisation_guest_count(p_org), organisation_pool_count(p_org)];
    raise sqlstate 'ZF0O9';
  exception when sqlstate 'ZF0O9' then null;
  end;
  return v;
end $$;
revoke execute on function workspace_transfer_counts(uuid) from public, anon, authenticated;

-- 3. Accepting, in one transaction: every check and everything bound to the Organisation. A refusal raises ZF0O2 with a short
-- code as its message, and nothing changes. The chat apps' secrets cannot be sealed here, so the caller passes them sealed for
-- the new Organisation together with the value each was made from (compare and set).
create function accept_workspace_transfer(
  p_transfer uuid, p_org uuid, p_admin text,
  p_slack_old text default null, p_slack_new text default null,
  p_wa_secret_old text default null, p_wa_secret_new text default null,
  p_wa_token_old text default null, p_wa_token_new text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t workspace_transfers;
  w workspaces;
  v_from uuid;
  v_to organisations;
  v_before int[]; v_after int[];
  v_slack text; v_wa text;
  v_holds boolean; v_shared boolean;
  v_auto boolean;
  v_offers jsonb;
  v_requests int;
  r record;
begin
  select * into t from workspace_transfers where id = p_transfer and state = 'waiting' and expires_at > now();
  if not found then raise exception 'gone' using errcode = 'ZF0O2'; end if;
  select organisation_id into v_from from workspaces where id = t.workspace_id;
  if v_from is null or v_from <> t.from_organisation_id or v_from = p_org then raise exception 'gone' using errcode = 'ZF0O2'; end if;

  -- The block lock of both Organisations (in one order, so two moves cannot wait on each other), then the Owners' lock.
  for r in select o from unnest(array[v_from, p_org]) as o order by o loop
    perform pg_advisory_xact_lock(hashtext('organisation_block:' || r.o::text));
  end loop;
  perform pg_advisory_xact_lock(hashtext('owners:' || t.workspace_id::text));
  -- Workspaces before Organisation rows before pool rows, the order everything else takes them in. The target's Trial
  -- Workspaces are locked too: the allowance count below may touch them.
  perform 1 from workspaces where id = t.workspace_id or (organisation_id = p_org and trial_ends_at is not null) order by id for update;
  select * into w from workspaces where id = t.workspace_id for update;
  perform 1 from organisations where id in (v_from, p_org) order by id for no key update;
  select * into t from workspace_transfers where id = p_transfer and state = 'waiting' for update;
  if not found or w.organisation_id <> v_from then raise exception 'gone' using errcode = 'ZF0O2'; end if;

  select * into v_to from organisations where id = p_org;
  if not found or v_to.implicit then raise exception 'gone' using errcode = 'ZF0O2'; end if;
  -- The one accepting is an Admin of the target, and the offer was addressed to them and nobody else.
  if not exists (select 1 from organisation_admins a where a.organisation_id = p_org and a.person_id = p_admin)
     or organisation_blocked(p_org, p_admin) then
    raise exception 'gone' using errcode = 'ZF0O2';
  end if;
  if not exists (select 1 from profiles p where p.id = p_admin and lower(p.email) = t.to_email) then
    raise exception 'gone' using errcode = 'ZF0O2';
  end if;
  if not exists (select 1 from memberships m where m.workspace_id = w.id and m.user_id = t.offered_by and m.role = 'owner') then
    raise exception 'owner_gone' using errcode = 'ZF0O2';
  end if;
  -- A move is no way out of a block: not for the offering Owner, not for anyone in the Workspace. The words are the plain
  -- "cannot be moved", so the other Organisation learns nothing about this one's blocks.
  if person_blocked(t.offered_by) or organisation_blocked(v_from, t.offered_by)
     or exists (select 1 from memberships m where m.workspace_id = w.id and organisation_blocked(v_from, m.user_id)) then
    raise exception 'not_movable' using errcode = 'ZF0O2';
  end if;
  if w.id = 'd3e00000-0000-4000-8000-000000000001'::uuid or w.practice_for is not null or w.showcase_id is not null
     or w.closed_because is not null or w.closed_by_admin_at is not null or w.importing_at is not null or w.deleting_at is not null
     or exists (select 1 from organisations where id = v_from and implicit) then
    raise exception 'not_movable' using errcode = 'ZF0O2';
  end if;
  if exists (select 1 from memberships m where m.workspace_id = w.id and organisation_blocked(p_org, m.user_id)) then
    raise exception 'blocked' using errcode = 'ZF0O2';
  end if;
  -- A running plan is never left without a Workspace: the way to Plan and billing would go with it.
  if workspace_holds_paid_plan(w.id) then
    raise exception 'paid_plan' using errcode = 'ZF0O2';
  end if;

  -- Chat apps. A connection belongs to an Organisation: one this Workspace holds moves with it only when no other Workspace
  -- there uses it and the new Organisation has none; one it only uses stays where it is.
  select exists (select 1 from slack_installations s where s.workspace_id = w.id and s.revoked_at is null) into v_holds;
  select exists (select 1 from workspaces x where x.organisation_id = v_from and x.id <> w.id and x.slack_used_at is not null) into v_shared;
  if v_holds and v_shared then raise exception 'slack_shared' using errcode = 'ZF0O2'; end if;
  if v_holds and exists (select 1 from slack_installations s where s.organisation_id = p_org and s.revoked_at is null) then
    raise exception 'slack_taken' using errcode = 'ZF0O2';
  end if;
  v_slack := case when v_holds then 'moved' when w.slack_used_at is not null then 'left' end;
  select exists (select 1 from whatsapp_connections c where c.workspace_id = w.id) into v_holds;
  select exists (select 1 from workspaces x where x.organisation_id = v_from and x.id <> w.id and x.whatsapp_used_at is not null) into v_shared;
  if v_holds and v_shared then raise exception 'whatsapp_shared' using errcode = 'ZF0O2'; end if;
  if v_holds and exists (select 1 from whatsapp_connections c where c.organisation_id = p_org) then
    raise exception 'whatsapp_taken' using errcode = 'ZF0O2';
  end if;
  v_wa := case when v_holds then 'moved' when w.whatsapp_used_at is not null then 'left' end;

  v_before := workspace_transfer_counts(p_org);

  -- The move itself.
  perform set_config('ziffr.workspace_transfer', w.id::text, true);
  update workspaces set organisation_id = p_org,
      slack_used_at = case when v_slack = 'left' then null else slack_used_at end,
      whatsapp_used_at = case when v_wa = 'left' then null else whatsapp_used_at end
    where id = w.id;
  perform set_config('ziffr.workspace_transfer', '', true);

  -- The new Organisation's allowances, counted with the Workspace in it: refused when the move takes one over its limit.
  v_after := workspace_transfer_counts(p_org);
  if v_after[1] > v_before[1] and v_after[1] > v_to.workspace_allowance then
    raise exception 'workspace_allowance' using errcode = 'ZF0O2';
  end if;
  if v_after[2] > v_before[2] and v_after[2] > v_to.people_allowance then
    raise exception 'people_allowance' using errcode = 'ZF0O2';
  end if;
  if v_after[3] > v_before[3] and v_after[3] > v_to.guest_allowance then
    raise exception 'guest_allowance' using errcode = 'ZF0O2';
  end if;
  if v_after[4] > v_before[4] and v_after[4] > (select metrics from organisation_pools where organisation_id = p_org) then
    raise exception 'metric_pool' using errcode = 'ZF0O2';
  end if;
  update organisation_pools set used = organisation_pool_count(organisation_id) where organisation_id in (v_from, p_org);

  -- A chat connection that moves: its row, its sealed secrets and the account links of this Workspace's people.
  if v_slack = 'moved' then
    if exists (select 1 from slack_installations s where s.workspace_id = w.id and s.revoked_at is null and s.token_sealed_by = 'organisation'
               and (p_slack_new is null or s.bot_token is distinct from p_slack_old)) then
      raise exception 'retry' using errcode = 'ZF0O2';
    end if;
    update slack_installations set organisation_id = p_org,
        bot_token = case when token_sealed_by = 'organisation' and revoked_at is null then p_slack_new else bot_token end
      where workspace_id = w.id;
    insert into slack_account_links (organisation_id, person_id, team_id, slack_user_id, matched_by, email, linked_at)
      select p_org, l.person_id, l.team_id, l.slack_user_id, l.matched_by, l.email, l.linked_at
      from slack_account_links l
      where l.organisation_id = v_from
        and l.team_id in (select s.team_id from slack_installations s where s.workspace_id = w.id and s.revoked_at is null)
        and exists (select 1 from memberships m where m.workspace_id = w.id and m.user_id = l.person_id)
      on conflict do nothing;
  end if;
  if v_wa = 'moved' then
    if exists (select 1 from whatsapp_connections c where c.workspace_id = w.id and c.secrets_sealed_by = 'organisation'
               and (p_wa_secret_new is null or p_wa_token_new is null or c.app_secret is distinct from p_wa_secret_old or c.token is distinct from p_wa_token_old)) then
      raise exception 'retry' using errcode = 'ZF0O2';
    end if;
    update whatsapp_connections set organisation_id = p_org,
        app_secret = case when secrets_sealed_by = 'organisation' then p_wa_secret_new else app_secret end,
        token = case when secrets_sealed_by = 'organisation' then p_wa_token_new else token end
      where workspace_id = w.id;
  end if;

  -- Offers stay within one Organisation: every live one to or from this Workspace ends.
  with ended as (
    update offers set withdrawn_at = now() where withdrawn_at is null and (source_workspace_id = w.id or target_workspace_id = w.id)
    returning case when source_workspace_id = w.id then target_workspace_id else source_workspace_id end as other
  ), counted as (select other, count(*) as n from ended group by other)
  select coalesce(jsonb_agg(jsonb_build_object('workspaceId', other, 'offers', n)), '[]'::jsonb) into v_offers from counted;

  -- The old Organisation's Admins' waiting requests for this Workspace end with their claim on it.
  with ended as (
    update organisation_request_workspaces rw set state = 'withdrawn', decided_at = now()
      where rw.workspace_id = w.id and rw.state = 'waiting' returning rw.request_id
  ), forgotten as (
    -- A request's addresses are held only while it waits.
    update organisation_requests set emails = '{}' where id in (select request_id from ended)
  ) select count(*) into v_requests from ended;

  -- "Add without asking" was agreed with the old Organisation's Admins, never with the new one's.
  v_auto := w.org_auto_add;
  if v_auto then
    -- An audit line still owed (org_auto_add_audit_due) stays owed.
    update workspaces set org_auto_add = false, org_auto_add_by = null where id = w.id;
  end if;

  update organisations set created_for_workspace_id = null where created_for_workspace_id = w.id;

  -- A priced Starter Kit's trial is once per Organisation: it goes with the Workspace, so the move starts none anew.
  insert into kit_trials (organisation_id, pack_id, trial_last_day)
    select p_org, k.pack_id, k.trial_last_day from kit_terms k where k.workspace_id = w.id
  on conflict (organisation_id, pack_id) do update set trial_last_day = least(kit_trials.trial_last_day, excluded.trial_last_day);

  -- Billing: someone who held a role only through this Workspace holds none in the old Organisation any more.
  for r in select m.user_id from memberships m where m.workspace_id = w.id loop
    perform organisation_billing_person_left(v_from, r.user_id, false);
  end loop;

  update workspace_transfers set state = 'accepted', to_organisation_id = p_org, answered_by = p_admin, answered_at = now(), to_email = null
    where id = t.id;

  -- Both Organisation Logs. The old one's line carries the name as it was and no link: later names are not theirs to see.
  insert into organisation_log (organisation_id, kind, actor_id, subject_person_id, workspace_id, details) values
    (v_from, 'Workspace moved out', p_admin, t.offered_by, null, jsonb_build_object('workspaceName', left(w.name, 120))),
    (p_org, 'Workspace moved in', p_admin, t.offered_by, w.id, jsonb_build_object('workspaceName', left(w.name, 120)));

  return jsonb_build_object('workspaceId', w.id, 'from', v_from, 'offeredBy', t.offered_by, 'slack', v_slack, 'whatsapp', v_wa,
    'offers', v_offers, 'requestsWithdrawn', v_requests, 'addWithoutAskingOff', v_auto);
end $$;
revoke execute on function accept_workspace_transfer(uuid, uuid, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function accept_workspace_transfer(uuid, uuid, text, text, text, text, text, text, text) to service_role;

-- A Showcase or Practice Workspace never moves, and an offer sends mail: the database refuses the row too.
create trigger practice_refuses before insert or update on workspace_transfers for each row execute function practice_refuses();


-- 4. An Offer reads both Workspaces' Organisations only once their rows are locked, so it cannot cross a move. Otherwise as it
-- was (20270609090000_showcase_flag).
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
  -- Both rows first, in one order: a Workspace being moved to another Organisation is waited for, then read as it is.
  perform 1 from workspaces where id in (new.source_workspace_id, new.target_workspace_id) order by id for share;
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
