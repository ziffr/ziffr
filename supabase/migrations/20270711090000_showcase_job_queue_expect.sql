-- Showcases from git, ticket 5 review: the apply's precondition and its source are decided where the job is made, under the
-- Showcase's lock, so nothing can change what is live between the check and the claim, and the job never exists without its source.
drop function showcase_job_queue(uuid, text, text, integer, integer, integer);
create function showcase_job_queue(p_showcase uuid, p_kind text, p_by text, p_builds_per_hour integer, p_max_workspaces integer, p_max_total integer,
  p_check_expect boolean default false, p_expect integer default null, p_source jsonb default null, p_provenance text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  part uuid;
  sname text;
  made uuid;
  claimed integer;
  live integer;
begin
  select partner_id, name into part, sname from showcases where id = p_showcase for update;
  if part is null then raise exception using errcode = 'ZF4S2', message = 'showcase_gone'; end if;
  if exists (select 1 from showcase_jobs where showcase_uuid = p_showcase and state in ('queued', 'running')) then
    raise exception using errcode = 'ZF4S2', message = 'showcase_job_active';
  end if;
  if p_check_expect then
    select seq into live from showcase_versions where showcase_uuid = p_showcase and state = 'live';
    if live is distinct from p_expect then
      raise exception using errcode = 'ZF4S2', message = 'showcase_expect_live ' || coalesce(live::text, 'none');
    end if;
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
  insert into showcase_jobs (showcase_uuid, showcase_name, partner_id, kind, created_by, source, provenance)
    values (p_showcase, sname, part, p_kind, p_by, p_source, p_provenance) returning id into made;
  return made;
end $$;
revoke all on function showcase_job_queue(uuid, text, text, integer, integer, integer, boolean, integer, jsonb, text) from public, anon, authenticated;
grant execute on function showcase_job_queue(uuid, text, text, integer, integer, integer, boolean, integer, jsonb, text) to service_role;
