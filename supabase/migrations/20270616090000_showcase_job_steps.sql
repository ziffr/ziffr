-- Showcase service, ticket 6 part B (spec 0101): the stepped job route. One call claims or continues ONE job and runs ONE bounded
-- step; where the build stands is kept in the job row, so a killed call is picked up by the next. Service role only (RLS on, no
-- policy, nothing granted), as the tables of part A.

-- 1. What the last successful build was made from: the file's digest (the Showcase's `bundle_digest` is the newest stored file; this
-- is the one that stands built), with `build_day` and `runner_version` already on the row. A build is unchanged only when all three
-- are as they were (decision 20): a new day or a new Runner version builds again.
alter table showcases add column built_digest text check (built_digest ~ '^[0-9a-f]{64}$');

-- 2. A call that runs a step holds the job until `lease_until`; a call that is killed lets it go by time, not by hand. `resumed`
-- is true when the call takes over a job whose earlier call did not finish its step.
alter table showcase_jobs add column lease_until timestamptz;
-- The claim also writes a token that only the call holding the job knows; its end-of-step write must show it, so a call that
-- stalled past its lease cannot overwrite where the call that took over stands.
alter table showcase_jobs add column lease_token uuid;

-- 2b. The service's own Runner person (profile "showcase-runner", made by the job code; no sign-in is ever linked to it, and the id
-- is no uuid, so no account can have it) owns the Workspaces it builds, so it may be a member of a Showcase Workspace as the
-- Installation Admin who ran the build was. The rest of the rule is as in 20270609090000_showcase_flag.
create or replace function showcase_members() returns trigger language plpgsql security definer set search_path = public as $$
declare
  made_up uuid;
begin
  if not is_showcase_workspace(new.workspace_id) then return new; end if;
  if tg_op = 'UPDATE' and new.user_id is not distinct from old.user_id and new.workspace_id is not distinct from old.workspace_id
    and new.role is not distinct from old.role then return new; end if;
  select made_up_in into made_up from profiles where id = new.user_id;
  if made_up is not null then
    if made_up is distinct from new.workspace_id or new.role = 'owner' then
      raise exception using errcode = 'ZF4P2', message = 'practice_refused:memberships';
    end if;
    return new;
  end if;
  if new.user_id <> 'showcase-runner' and not exists (select 1 from installation_admins a where a.person_id = new.user_id) then
    raise exception using errcode = 'ZF4P2', message = 'practice_refused:memberships';
  end if;
  return new;
end $$;

-- 3. Claims one job under a lock, in this order: (a) a running job with no sign of life for `p_stale` fails in plain words and its
-- Showcase is marked failed; (b) a running job whose lease has run out is taken over; (c) when fewer than `p_max_running` run, a
-- waiting job starts: the Partner with the fewest running jobs first, then the oldest, so one Partner's many Showcases cannot keep
-- another's waiting; (d) else the running job that waited longest since its last step gets the next one. At most one job per Showcase is not finished (the unique index of part A), so no
-- Showcase is built twice at once. Answers no row when nothing is due.
create function showcase_job_claim(p_stale interval, p_lease interval, p_max_running integer)
returns table (job_id uuid, showcase_uuid uuid, showcase_id text, partner_id uuid, kind text, cursor jsonb, cancel_requested boolean, resumed boolean, lease_token uuid)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  picked uuid;
  was_leased boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('showcase_job_claim'));
  -- (a) The sweep.
  with dead as (
    update showcase_jobs j set state = 'failed', finished_at = now(), lease_until = null, lease_token = null,
      error = 'The build stopped answering and was given up. Queue it again; what was built so far is taken over.'
    where j.state = 'running' and coalesce(j.heartbeat_at, j.started_at, j.created_at) < now() - p_stale and (j.lease_until is null or j.lease_until < now())
    returning j.showcase_uuid as su
  )
  update showcases s set state = 'failed' from dead d where s.id = d.su and s.state = 'building';
  -- (b) A running job whose lease ran out (not one let go at the end of a step) means the earlier call was killed in its step: it
  -- is taken over first, `resumed`.
  select j.id into picked from showcase_jobs j
    where j.state = 'running' and j.lease_until is not null and j.lease_until < now()
    order by coalesce(j.heartbeat_at, j.started_at) asc limit 1 for update skip locked;
  if picked is not null then
    was_leased := true;
  elsif (select count(*) from showcase_jobs where state = 'running') < p_max_running then
    -- (c) A free slot goes to the fairest waiting job, before a running one gets another step: one big file holds one slot
    -- and cannot keep the others from starting.
    select j.id into picked from showcase_jobs j
      where j.state = 'queued'
      order by (select count(*) from showcase_jobs r where r.partner_id = j.partner_id and r.state = 'running'), j.created_at asc
      limit 1 for update skip locked;
    if picked is not null then
      update showcase_jobs set state = 'running', started_at = now() where id = picked;
    end if;
  end if;
  if picked is null then
    -- (d) Otherwise the running job that waited longest since its last step gets the next one (a round, so no job starves).
    select j.id into picked from showcase_jobs j
      where j.state = 'running' and j.lease_until is null
      order by coalesce(j.heartbeat_at, j.started_at) asc limit 1 for update skip locked;
  end if;
  if picked is null then return; end if;
  update showcase_jobs set lease_until = now() + p_lease, heartbeat_at = now(), lease_token = gen_random_uuid() where id = picked;
  return query
    select j.id, j.showcase_uuid, s.showcase_id, j.partner_id, j.kind, j.cursor, j.cancel_requested_at is not null, was_leased, j.lease_token
    from showcase_jobs j join showcases s on s.id = j.showcase_uuid where j.id = picked;
end $$;
revoke all on function showcase_job_claim(interval, interval, integer) from public, anon, authenticated;
grant execute on function showcase_job_claim(interval, interval, integer) to service_role;
