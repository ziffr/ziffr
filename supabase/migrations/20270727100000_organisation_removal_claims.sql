-- Removal as a request, and Remove now (spec 0114 ticket 4, review round 1). Three things the database settles atomically, so
-- parallel calls cannot get past a limit or a rule:
--   1. organisation_removal_claims + claim_removal_slots(): "Remove now" is limited per Organisation Admin and per Workspace
--      per hour; the slots are CLAIMED (a row is inserted) before the removal runs, under advisory locks, always the Admin's
--      first and then the Workspaces' in sorted order, so two calls never both pass on the same count.
--   2. A waiting Removal Request is unique per person and Workspace (a partial unique index on a copy of the person's id).
--   3. claim_removal_answer(): an Owner's answer claims the waiting row only if the Admin who asked is still an Organisation
--      Admin, in the same statement, so a step-down between claim and check cannot slip through.
-- Claims hold opaque ids only (no names, no content). Written and read only by the core, with the service role.
create table organisation_removal_claims (
  id bigint generated always as identity primary key,
  organisation_id uuid not null references organisations(id) on delete cascade,
  -- A person id, as organisation_log: no foreign key, so erasing a person never needs this row.
  admin_id text not null,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index on organisation_removal_claims (admin_id, created_at);
create index on organisation_removal_claims (workspace_id, created_at);
alter table organisation_removal_claims enable row level security;
revoke all on table organisation_removal_claims from public, anon, authenticated;

insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_removal_claims', 'admin_id', 'kept', null);

insert into demo_closed_tables (table_name, reason) values
  ('organisation_removal_claims', 'Removals by an Organisation Admin never happen in the demo, so neither do their limit claims.')
on conflict (table_name) do nothing;
select attach_demo_guard('organisation_removal_claims');
-- Showcase and Practice Workspaces: nothing is removed there, so nothing is claimed there.
create trigger practice_refuses before insert or update on organisation_removal_claims for each row execute function practice_refuses();

-- Claims older than a day mean nothing to the limit; kept an hour is enough, a day leaves room for clock skew. Pruned on each claim.
create function claim_removal_slots(p_organisation uuid, p_admin text, p_workspaces uuid[], p_admin_cap integer, p_workspace_cap integer)
returns text language plpgsql security definer set search_path = public as $$
declare w uuid; ordered uuid[]; since timestamptz := now() - interval '1 hour';
begin
  select coalesce(array_agg(distinct x order by x), '{}') into ordered from unnest(p_workspaces) x;
  if cardinality(ordered) = 0 then return 'ok'; end if;
  -- Always the Admin first, then the Workspaces in id order: no two calls wait on each other in a circle.
  perform pg_advisory_xact_lock(hashtext('org_remove_admin:' || p_admin));
  foreach w in array ordered loop
    perform pg_advisory_xact_lock(hashtext('org_remove_ws:' || w::text));
  end loop;
  if (select count(*) from organisation_removal_claims where admin_id = p_admin and created_at >= since) + cardinality(ordered) > p_admin_cap then
    return 'admin';
  end if;
  foreach w in array ordered loop
    if (select count(*) from organisation_removal_claims where workspace_id = w and created_at >= since) + 1 > p_workspace_cap then
      return 'workspace';
    end if;
  end loop;
  delete from organisation_removal_claims where created_at < now() - interval '1 day';
  insert into organisation_removal_claims (organisation_id, admin_id, workspace_id) select p_organisation, p_admin, x from unnest(ordered) x;
  return 'ok';
end $$;
revoke all on function claim_removal_slots(uuid, text, uuid[], integer, integer) from public, anon, authenticated;
grant execute on function claim_removal_slots(uuid, text, uuid[], integer, integer) to service_role;

-- One waiting Removal Request per person and Workspace, whatever calls run in parallel. The person's id is copied onto the
-- Workspace row (null for every other kind and for a removal that is not waiting) so a plain partial index can hold the rule.
alter table organisation_request_workspaces add column removal_subject text;
create unique index organisation_request_workspaces_one_waiting_removal on organisation_request_workspaces (workspace_id, removal_subject)
  where state = 'waiting' and removal_subject is not null;
insert into person_references (table_name, column_name, treatment, erasing) values
  ('organisation_request_workspaces', 'removal_subject', 'kept', null);

-- An Owner's answer: claims the waiting row of a removal request for this Workspace, only if the Admin who asked still is an
-- Organisation Admin of that Organisation. Returns the request's facts, or no row when nothing was claimed.
create function claim_removal_answer(p_id bigint, p_workspace uuid, p_decider text)
returns table (organisation_id uuid, requested_by text, subject_person_id text) language plpgsql security definer set search_path = public as $$
begin
  return query
  with claimed as (
    update organisation_request_workspaces w set state = 'approved', decided_by = p_decider, decided_at = now()
    from organisation_requests r
    where w.id = p_id and w.workspace_id = p_workspace and w.state = 'waiting' and r.id = w.request_id and r.kind = 'removal'
      and r.subject_person_id is not null
      and exists (select 1 from organisation_admins a where a.organisation_id = r.organisation_id and a.person_id = r.requested_by)
    returning r.organisation_id, r.requested_by, r.subject_person_id
  )
  select c.organisation_id, c.requested_by, c.subject_person_id from claimed c;
end $$;
revoke all on function claim_removal_answer(bigint, uuid, text) from public, anon, authenticated;
grant execute on function claim_removal_answer(bigint, uuid, text) to service_role;
