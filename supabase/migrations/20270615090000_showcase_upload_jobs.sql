-- Showcase service, ticket 6 part A (spec 0101): the uploaded Showcase File, the quotas of a Partner and the queue of build jobs.
-- Everything here is for the service role only (RLS on, no policy, nothing granted); the core and nothing else reads or writes it.

-- 1. What a Partner may hold (decision 23). The Installation's own defaults are the column defaults.
alter table showcase_partners
  add column max_workspaces integer not null default 100 check (max_workspaces between 0 and 5000),
  add column max_workspaces_per_showcase integer not null default 50 check (max_workspaces_per_showcase between 0 and 100),
  add column max_uploads_per_hour integer not null default 20 check (max_uploads_per_hour between 0 and 10000),
  add column max_builds_per_hour integer not null default 20 check (max_builds_per_hour between 0 and 10000);

-- The staff Partner holds more (decision 23).
update showcase_partners set max_workspaces = 500, max_builds_per_hour = 100 where slug = 'ziffr';

-- 2. The stored bundle: one per Showcase, the bytes as uploaded (a zip or JSON, at most 5 MB, checked before it is stored).
create table showcase_bundles (
  showcase_uuid uuid primary key references showcases (id) on delete cascade,
  bytes bytea not null check (octet_length(bytes) <= 5000000),
  content_type text not null check (content_type in ('application/zip', 'application/json')),
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  workspaces integer not null check (workspaces between 1 and 100),
  stored_at timestamptz not null default now(),
  stored_by text references profiles (id) on delete set null
);
alter table showcase_bundles enable row level security;

-- 3. The upload log that "uploads per hour" counts (an upload of the same bytes is not logged: it changes nothing).
create table showcase_upload_log (
  id bigint generated always as identity primary key,
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  at timestamptz not null default now()
);
create index showcase_upload_log_partner_at on showcase_upload_log (partner_id, at);
alter table showcase_upload_log enable row level security;

-- 4. Build jobs. At most one that is not finished per Showcase (the unique index below), so a second `apply` is a clear 409.
create table showcase_jobs (
  id uuid primary key default gen_random_uuid(),
  showcase_uuid uuid not null references showcases (id) on delete cascade,
  partner_id uuid not null references showcase_partners (id) on delete cascade,
  kind text not null check (kind in ('apply', 'verify', 'reset', 'delete')),
  state text not null default 'queued' check (state in ('queued', 'running', 'done', 'failed', 'cancelled')),
  -- Exact progress: `done` of `total` steps and the plain name of the step now.
  progress jsonb not null default '{"done":0,"total":0,"step":""}'::jsonb,
  -- Where the stepped build stands between calls (the Runner's own cursor); never shown to a caller.
  cursor jsonb,
  report jsonb,
  -- Plain words for a person; never a path, a stack or database text.
  error text check (char_length(error) <= 400),
  cancel_requested_at timestamptz,
  heartbeat_at timestamptz,
  created_by text references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create unique index showcase_jobs_one_active on showcase_jobs (showcase_uuid) where state in ('queued', 'running');
create index showcase_jobs_partner on showcase_jobs (partner_id, created_at);
create index showcase_jobs_state on showcase_jobs (state, created_at);
alter table showcase_jobs enable row level security;

revoke all on showcase_bundles, showcase_upload_log, showcase_jobs from public, anon, authenticated;

-- 4b. What a Showcase has CLAIMED: the larger of the Workspaces it has built and those its stored file makes (so a file
-- uploaded and not yet built counts). `p_partner` null counts every Showcase; `p_except` leaves one out (the one being changed).
create function showcase_claimed(p_partner uuid, p_except uuid) returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(greatest(
    (select count(*) from workspaces w where w.showcase_id = s.showcase_id),
    coalesce((select b.workspaces from showcase_bundles b where b.showcase_uuid = s.id), 0)
  )), 0)::integer
  from showcases s
  where (p_partner is null or s.partner_id = p_partner) and (p_except is null or s.id <> p_except)
$$;
revoke all on function showcase_claimed(uuid, uuid) from public, anon, authenticated;
grant execute on function showcase_claimed(uuid, uuid) to service_role;

-- 5. Stores a bundle. Under a lock on the Showcase: the same bytes again change nothing ('unchanged'), a job that is not finished
-- refuses a new file, and the hour's uploads of the Partner are counted where two uploads at once cannot both take the last place.
create function showcase_bundle_put(p_showcase uuid, p_bytes bytea, p_type text, p_digest text, p_workspaces integer, p_by text, p_uploads_per_hour integer, p_max_workspaces integer, p_max_total integer)
returns text language plpgsql security definer set search_path = public as $$
declare
  part uuid;
  had text;
  others integer;
begin
  select partner_id into part from showcases where id = p_showcase for update;
  if part is null then raise exception using errcode = 'ZF4S2', message = 'showcase_gone'; end if;
  select digest into had from showcase_bundles where showcase_uuid = p_showcase;
  if had = p_digest then return 'unchanged'; end if;
  if exists (select 1 from showcase_jobs where showcase_uuid = p_showcase and state in ('queued', 'running')) then
    raise exception using errcode = 'ZF4S2', message = 'showcase_job_active';
  end if;
  perform 1 from showcase_partners where id = part for update;
  if (select count(*) from showcase_upload_log where partner_id = part and at > now() - interval '1 hour') >= p_uploads_per_hour then
    raise exception using errcode = 'ZF4S2', message = 'showcase_upload_quota';
  end if;
  -- The Workspaces claimed by the Partner's other Showcases, under the Partner's lock; the whole Installation's under one
  -- advisory lock, so two uploads at once cannot both take the last place.
  others := showcase_claimed(part, p_showcase);
  if others + p_workspaces > p_max_workspaces then
    raise exception using errcode = 'ZF4S2', message = 'showcase_partner_quota ' || others;
  end if;
  perform pg_advisory_xact_lock(hashtext('showcase_workspaces_total'));
  others := showcase_claimed(null, p_showcase);
  if others + p_workspaces > p_max_total then
    raise exception using errcode = 'ZF4S2', message = 'showcase_total_quota';
  end if;
  insert into showcase_bundles (showcase_uuid, bytes, content_type, digest, workspaces, stored_by)
    values (p_showcase, p_bytes, p_type, p_digest, p_workspaces, p_by)
    on conflict (showcase_uuid) do update set bytes = excluded.bytes, content_type = excluded.content_type, digest = excluded.digest,
      workspaces = excluded.workspaces, stored_at = now(), stored_by = excluded.stored_by;
  insert into showcase_upload_log (partner_id) values (part);
  update showcases set bundle_digest = p_digest where id = p_showcase;
  return 'stored';
end $$;
revoke all on function showcase_bundle_put(uuid, bytea, text, text, integer, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function showcase_bundle_put(uuid, bytea, text, text, integer, text, integer, integer, integer) to service_role;

-- 6. Queues one job for a Showcase: refused while another is not finished (409) and past the Partner's builds per hour.
create function showcase_job_queue(p_showcase uuid, p_kind text, p_by text, p_builds_per_hour integer, p_max_workspaces integer, p_max_total integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  part uuid;
  made uuid;
  claimed integer;
begin
  select partner_id into part from showcases where id = p_showcase for update;
  if part is null then raise exception using errcode = 'ZF4S2', message = 'showcase_gone'; end if;
  if exists (select 1 from showcase_jobs where showcase_uuid = p_showcase and state in ('queued', 'running')) then
    raise exception using errcode = 'ZF4S2', message = 'showcase_job_active';
  end if;
  perform 1 from showcase_partners where id = part for update;
  if p_kind in ('apply', 'reset') and (select count(*) from showcase_jobs where partner_id = part and kind in ('apply', 'reset') and created_at > now() - interval '1 hour') >= p_builds_per_hour then
    raise exception using errcode = 'ZF4S2', message = 'showcase_build_quota';
  end if;
  -- A build takes the Workspaces its file makes: the Partner's claim (this Showcase included) and the Installation's must still fit.
  if p_kind in ('apply', 'reset') then
    claimed := showcase_claimed(part, null);
    if claimed > p_max_workspaces then
      raise exception using errcode = 'ZF4S2', message = 'showcase_partner_quota ' || (claimed - showcase_claimed(part, p_showcase));
    end if;
    perform pg_advisory_xact_lock(hashtext('showcase_workspaces_total'));
    if showcase_claimed(null, null) > p_max_total then
      raise exception using errcode = 'ZF4S2', message = 'showcase_total_quota';
    end if;
  end if;
  insert into showcase_jobs (showcase_uuid, partner_id, kind, created_by) values (p_showcase, part, p_kind, p_by) returning id into made;
  return made;
end $$;
revoke all on function showcase_job_queue(uuid, text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function showcase_job_queue(uuid, text, text, integer, integer, integer) to service_role;

-- 7. Cancels a job: one still waiting ends at once; one that runs is asked to stop and tear down what it built (the job route does that).
create function showcase_job_cancel(p_job uuid, p_partner uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  was text;
begin
  select state into was from showcase_jobs where id = p_job and partner_id = p_partner for update;
  if was is null then raise exception using errcode = 'ZF4S2', message = 'showcase_job_gone'; end if;
  if was = 'queued' then
    update showcase_jobs set state = 'cancelled', finished_at = now() where id = p_job;
    return 'cancelled';
  elsif was = 'running' then
    update showcase_jobs set cancel_requested_at = coalesce(cancel_requested_at, now()) where id = p_job;
    return 'cancelling';
  end if;
  return was;
end $$;
revoke all on function showcase_job_cancel(uuid, uuid) from public, anon, authenticated;
grant execute on function showcase_job_cancel(uuid, uuid) to service_role;

-- 8. Tidy-up: finished jobs go after 30 days, the upload log after two days. Called by the job route (the clock).
create function showcase_jobs_cleanup() returns integer language plpgsql security definer set search_path = public as $$
declare
  n integer;
begin
  delete from showcase_jobs where state in ('done', 'failed', 'cancelled') and finished_at < now() - interval '30 days';
  get diagnostics n = row_count;
  delete from showcase_upload_log where at < now() - interval '2 days';
  return n;
end $$;
revoke all on function showcase_jobs_cleanup() from public, anon, authenticated;
grant execute on function showcase_jobs_cleanup() to service_role;

-- 9. What erasing a person does with these (spec 0071).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_bundles', 'stored_by', 'erased', 'value'),
  ('showcase_jobs', 'created_by', 'erased', 'value');
