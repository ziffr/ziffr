-- Spec 0101 decision 18/22: a `delete` job ends with the record of its Showcase, so the job must outlive it: a Partner follows
-- the job to its end (`GET /jobs/{id}` answers "done", not 404). The job keeps the Showcase's name (the Partner's own word) and
-- loses only the link to the deleted row. Rows are still deleted only after the teardown (the database refuses otherwise).

alter table showcase_jobs add column showcase_name text check (char_length(showcase_name) <= 40);
update showcase_jobs j set showcase_name = s.name from showcases s where s.id = j.showcase_uuid;

alter table showcase_jobs alter column showcase_uuid drop not null;
alter table showcase_jobs drop constraint showcase_jobs_showcase_uuid_fkey;
alter table showcase_jobs add constraint showcase_jobs_showcase_uuid_fkey foreign key (showcase_uuid) references showcases (id) on delete set null;

create or replace function showcase_job_queue(p_showcase uuid, p_kind text, p_by text, p_builds_per_hour integer, p_max_workspaces integer, p_max_total integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  part uuid;
  sname text;
  made uuid;
  claimed integer;
begin
  select partner_id, name into part, sname from showcases where id = p_showcase for update;
  if part is null then raise exception using errcode = 'ZF4S2', message = 'showcase_gone'; end if;
  if exists (select 1 from showcase_jobs where showcase_uuid = p_showcase and state in ('queued', 'running')) then
    raise exception using errcode = 'ZF4S2', message = 'showcase_job_active';
  end if;
  perform 1 from showcase_partners where id = part for update;
  if p_kind in ('apply', 'reset') and (select count(*) from showcase_jobs where partner_id = part and kind in ('apply', 'reset') and created_at > now() - interval '1 hour') >= p_builds_per_hour then
    raise exception using errcode = 'ZF4S2', message = 'showcase_build_quota';
  end if;
  if p_kind in ('apply', 'reset') then
    claimed := showcase_claimed(part, null);
    if claimed > p_max_workspaces then
      raise exception using errcode = 'ZF4S2', message = 'showcase_partner_quota ' || showcase_claimed(part, p_showcase);
    end if;
    perform pg_advisory_xact_lock(hashtext('showcase_workspaces_total'));
    if showcase_claimed(null, null) > p_max_total then
      raise exception using errcode = 'ZF4S2', message = 'showcase_total_quota';
    end if;
  end if;
  insert into showcase_jobs (showcase_uuid, showcase_name, partner_id, kind, created_by) values (p_showcase, sname, part, p_kind, p_by) returning id into made;
  return made;
end $$;
revoke all on function showcase_job_queue(uuid, text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function showcase_job_queue(uuid, text, text, integer, integer, integer) to service_role;

-- A job whose Showcase is gone ends at the next claim (it cannot hold a slot): see (a0).
create or replace function showcase_job_claim(p_stale interval, p_lease interval, p_max_running integer)
returns table (job_id uuid, showcase_uuid uuid, showcase_id text, partner_id uuid, kind text, cursor jsonb, cancel_requested boolean, resumed boolean, lease_token uuid)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  picked uuid;
  was_leased boolean := false;
begin
  perform pg_advisory_xact_lock(hashtext('showcase_job_claim'));
  -- (a0) A job whose Showcase record is gone (showcase_uuid null) can never be run: it ends here, in the same transaction, so it
  -- never holds a running slot or the Partner's place. A delete job that had reached its last step is done; any other fails.
  update showcase_jobs j set state = case when j.kind = 'delete' and j.cursor ->> 'phase' = 'remove' then 'done' else 'failed' end,
    report = case when j.kind = 'delete' and j.cursor ->> 'phase' = 'remove' then '{"deleted":true}'::jsonb else j.report end,
    error = case when j.kind = 'delete' and j.cursor ->> 'phase' = 'remove' then null else 'The Showcase was deleted before this job ended.' end,
    finished_at = now(), lease_until = null, lease_token = null, cursor = null
  where j.showcase_uuid is null and j.state in ('queued', 'running');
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
