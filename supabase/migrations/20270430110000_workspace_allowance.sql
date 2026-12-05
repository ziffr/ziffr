-- Workspace Allowance (spec 0087 ticket 1B, D2 and D9/A4; GLOSSARY: Workspace Allowance, Organisation, Workspace).
-- The most Workspaces an Organisation may hold, as a stored copy of the resolved Feature Access key `workspaces`. null is no limit,
-- which is what every Organisation has until ticket 8 switches the free defaults on: nothing here refuses anything yet.
-- One nullable column on organisations (no new table, so no new route between memberships and workspaces for PostgREST to read
-- as a junction). The core rewrites it on a Cloud push and refreshes it when the guard refuses; a License install and the daily
-- job will rewrite it later. A stale low value must never refuse a create the License allows, so the core re-resolves once and retries.
alter table organisations add column workspace_allowance integer check (workspace_allowance is null or workspace_allowance between 0 and 1000000000);

-- Backfill from what Ziffr Cloud already pushed for the Organisation (a live override, else its Size). Organisations nothing was
-- pushed for stay null: no limit. A value pushed for an account (not an Organisation) is picked up by the first refresh.
-- A pushed value that is not a whole number from 1 to 1,000,000,000 becomes null (no limit) instead of aborting the migration.
update organisations o set workspace_allowance = case when v.n_text ~ '^[0-9]{1,10}$' and v.n_text::bigint between 1 and 1000000000 then v.n_text::integer end
from (
  select o2.id,
    (case when jsonb_typeof(coalesce(
        (select ov.value from feature_access_organisation_overrides ov where ov.organisation_id = o2.id and ov.key = 'workspaces' and (ov.ends_at is null or ov.ends_at > now())),
        (select s.value from feature_access_organisations fo join feature_access_sizes s on s.size = fo.size and s.key = 'workspaces' where fo.organisation_id = o2.id))) = 'number'
      then coalesce(
        (select ov.value from feature_access_organisation_overrides ov where ov.organisation_id = o2.id and ov.key = 'workspaces' and (ov.ends_at is null or ov.ends_at > now())),
        (select s.value from feature_access_organisations fo join feature_access_sizes s on s.size = fo.size and s.key = 'workspaces' where fo.organisation_id = o2.id))
      #>> '{}' end) as n_text
  from organisations o2
) v
where o.id = v.id and v.n_text is not null and not o.implicit;

-- How many Workspaces of an Organisation count towards the allowance: not the demo, a Practice Workspace, a Trial Workspace, or one
-- closed because its Size was cancelled (they are closing; counting them would block a paying customer).
-- Volatile on purpose: a stable function reads the snapshot of the statement that called it, which misses the row the guard trigger
-- is checking (and any row committed while it waited for the lock), so a full Organisation would never be refused.
create function organisation_workspace_count(p_org uuid) returns int
language sql volatile security definer set search_path = public as $$
  select count(*)::int from workspaces w
  where w.organisation_id = p_org and w.id <> 'd3e00000-0000-4000-8000-000000000001'::uuid
    and w.trial_ends_at is null and w.practice_for is null and w.closed_because is null
$$;
revoke execute on function organisation_workspace_count(uuid) from public, anon, authenticated;
grant execute on function organisation_workspace_count(uuid) to service_role;

-- The guard (A4): a Workspace that becomes a counted one (it is inserted as one, or a Trial Workspace becomes ordinary) is refused
-- when the Organisation already holds its allowance. The Organisation row is locked first, so two at once cannot both take the
-- last place. The demo skips it. Reopening a cancelled Workspace (closed_because) is not in the update list: it counts, never refused.
create function workspaces_within_allowance() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_allowance int; v_count int;
begin
  if new.id = 'd3e00000-0000-4000-8000-000000000001'::uuid or new.trial_ends_at is not null or new.practice_for is not null or new.closed_because is not null then
    return null;
  end if;
  -- Already counted, or a cancelled Workspace being reopened (it counts afterwards, never refused: spec 0087 D9).
  if tg_op = 'UPDATE' and ((old.trial_ends_at is null and old.practice_for is null) or old.closed_because is not null) then return null; end if;
  -- Read without a lock first: every insert into workspaces already holds a shared lock on the Organisation row (foreign key), so
  -- `for update` here would deadlock two concurrent creates even when nothing is limited. Only a limited Organisation is locked,
  -- with `for no key update` (it does not conflict with the foreign key's share lock, but two creates still queue).
  select workspace_allowance into v_allowance from organisations where id = new.organisation_id;
  if v_allowance is null then return null; end if;
  select workspace_allowance into v_allowance from organisations where id = new.organisation_id for no key update;
  if v_allowance is null then return null; end if;
  v_count := organisation_workspace_count(new.organisation_id);
  if v_count > v_allowance then
    raise exception using errcode = 'ZF449', message = 'workspace_allowance', detail = (v_count - 1)::text || '/' || v_allowance::text;
  end if;
  return null;
end $$;
revoke execute on function workspaces_within_allowance() from public, anon, authenticated;
create trigger workspaces_within_allowance after insert or update of trial_ends_at, practice_for on workspaces
  for each row execute function workspaces_within_allowance();
