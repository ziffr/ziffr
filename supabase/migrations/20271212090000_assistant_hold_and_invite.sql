-- Hold, notice and undo for Assistant Proposals (spec 0134, sections 8 and 9, ticket #3599), and several Shares for one invitation
-- (ticket #3601). A confirmed change to an outside address is 'held' until hold_until, can be stopped until then, and is claimed back
-- by the release job. Moved only by the functions below, each in one transaction. Add-only.
alter table assistant_proposals
  add column confirmed_at timestamptz,
  add column hold_until timestamptz,
  add column undone_at timestamptz,
  -- What this confirm counts towards the day's limits, such as {"invitations":1,"shares":2}. Numbers only.
  add column uses jsonb,
  -- When the person was emailed the notice: without it nothing held is released.
  add column notified_at timestamptz,
  -- Stop or "This was not me" while it was being run: the run checks it before and after.
  add column cancel_requested_at timestamptz,
  -- What a run has made so far, ids only, so that a run that fails afterwards can still be undone.
  add column made jsonb;
create index assistant_proposals_held on assistant_proposals (hold_until) where state = 'held';

-- Takes a confirmed change's share of the day's limits, under a lock per person so two connections cannot both take the last one.
-- Counts everything confirmed in the last 24 hours, stopped ones too. Answers 'ok' and notes the confirm, else the name of the full limit.
create function assistant_limit_take(p_id uuid, p_uses jsonb, p_max jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_person text;
  k text;
  n bigint;
begin
  select person_id into v_person from assistant_proposals where id = p_id and state = 'confirmed';
  if not found then return 'gone'; end if;
  perform pg_advisory_xact_lock(hashtext('assistant_proposal:' || v_person));
  for k in select jsonb_object_keys(p_uses) loop
    select coalesce(sum((uses ->> k)::bigint), 0) into n from assistant_proposals
      where person_id = v_person and confirmed_at > now() - interval '24 hours' and id <> p_id;
    if (p_uses ->> k)::bigint > 0 and n + (p_uses ->> k)::bigint > coalesce((p_max ->> k)::bigint, 0) then return k; end if;
  end loop;
  update assistant_proposals set uses = p_uses, confirmed_at = now() where id = p_id;
  return 'ok';
end $$;

-- Holds a claimed proposal: it leaves after p_minutes unless stopped. The fingerprint is replaced by one the release job can check.
create function assistant_proposal_hold(p_id uuid, p_result text, p_fingerprint text, p_minutes integer) returns timestamptz
language sql security definer set search_path = public as $$
  update assistant_proposals set state = 'held', result = p_result, fingerprint = p_fingerprint,
      hold_until = now() + make_interval(mins => p_minutes), decided_at = now()
    where id = p_id and state = 'confirmed'
    returning hold_until
$$;

-- Claims the held proposals whose time has come, for one run of the release job. A row claimed here can no longer be stopped.
create function assistant_proposal_release_claim(p_limit integer) returns setof assistant_proposals
language sql security definer set search_path = public as $$
  update assistant_proposals set state = 'confirmed', decided_at = now()
    where id in (select id from assistant_proposals where state = 'held' and hold_until <= now() order by hold_until limit p_limit for update skip locked)
    returning *
$$;

-- Stops a held proposal, or asks the run of a confirmed one to take it back, in one statement, so that a press at the moment a
-- proposal is being held is not lost. Answers 'stopped', 'confirmed' (asked) or null (neither).
create function assistant_proposal_stop(p_id uuid) returns text
language sql security definer set search_path = public as $$
  update assistant_proposals set
      state = case when state = 'held' then 'stopped' else state end,
      cancel_requested_at = case when state = 'confirmed' then now() else cancel_requested_at end,
      decided_at = case when state = 'held' then now() else decided_at end
    where id = p_id and state in ('held', 'confirmed')
    returning state
$$;

-- invite_and_share (20270725300000) for several things at once, each as a view: the invitation and all its pending shares in one
-- transaction. The same checks: the sharer is a member who may share and owns each thing.
create function invite_and_share_many(
  p_workspace uuid, p_token_hash text, p_email text, p_role text, p_created_by text, p_expires timestamptz, p_address_key text, p_shares jsonb
) returns bigint language plpgsql security definer set search_path = public as $$
declare made bigint; owner_of text; sharer text; s record;
begin
  if p_role not in ('member', 'guest') or jsonb_array_length(p_shares) not between 1 and 10 then
    raise exception 'invite_and_share_many: not allowed' using errcode = 'ZF4S1';
  end if;
  select role into sharer from memberships where workspace_id = p_workspace and user_id = p_created_by;
  if sharer is null or sharer not in ('owner', 'admin', 'member') then raise exception 'invite_and_share_many: not allowed' using errcode = 'ZF4S1'; end if;
  delete from invitation_shares x using invitations i where x.invitation_id = i.id and x.workspace_id = p_workspace and i.expires_at <= now() and x.applied_at is null;
  insert into invitations (workspace_id, token_hash, email, role, created_by, expires_at, address_key)
    values (p_workspace, p_token_hash, p_email, p_role, p_created_by, p_expires, p_address_key) returning id into made;
  for s in select * from jsonb_to_recordset(p_shares) as t(type text, id int) loop
    if s.type not in ('metric', 'dashboard') then raise exception 'invite_and_share_many: not allowed' using errcode = 'ZF4S1'; end if;
    execute format('select owner_id from %I where id = $1 and workspace_id = $2', case s.type when 'metric' then 'metrics' else 'dashboards' end)
      into owner_of using s.id, p_workspace;
    if owner_of is distinct from p_created_by then raise exception 'invite_and_share_many: not allowed' using errcode = 'ZF4S1'; end if;
    insert into invitation_shares (invitation_id, workspace_id, object_type, object_id, role) values (made, p_workspace, s.type, s.id, 'viewer');
  end loop;
  return made;
end $$;

revoke all on function assistant_limit_take(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function assistant_proposal_hold(uuid, text, text, integer) from public, anon, authenticated;
revoke all on function assistant_proposal_release_claim(integer) from public, anon, authenticated;
revoke all on function assistant_proposal_stop(uuid) from public, anon, authenticated;
revoke all on function invite_and_share_many(uuid, text, text, text, text, timestamptz, text, jsonb) from public, anon, authenticated;
grant execute on function assistant_limit_take(uuid, jsonb, jsonb) to service_role;
grant execute on function assistant_proposal_hold(uuid, text, text, integer) to service_role;
grant execute on function assistant_proposal_release_claim(integer) to service_role;
grant execute on function assistant_proposal_stop(uuid) to service_role;
grant execute on function invite_and_share_many(uuid, text, text, text, text, timestamptz, text, jsonb) to service_role;
