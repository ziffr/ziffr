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
