-- Export Runs (GLOSSARY: Export Run; spec 0132, ticket 2, #3516): one row per run of a Scheduled Export, the Metrics its files
-- hold, and the files themselves in chunks sealed with the Workspace Key. The run's row stays; the files are deleted after
-- their time, and at once when what they hold may no longer be given out. Add-only.

create table export_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references workspaces(id) on delete cascade,
  -- No foreign key: the record of a run stays when its Scheduled Export is deleted.
  export_id uuid not null,
  export_name text not null,
  number integer not null,
  started_by text references profiles(id) on delete set null,
  -- The due time a scheduled run is for; null for Run now.
  due_at timestamptz,
  format text not null check (format in ('csv', 'json')),
  status text not null default 'running' check (status in ('running', 'ready', 'failed')),
  failure text check (failure in ('too_large', 'withdrawn', 'interrupted', 'error')),
  -- The limit in megabytes a run that was too large went over.
  limit_mb integer,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  expires_at timestamptz not null,
  size_bytes bigint,
  row_count integer,
  metric_count integer,
  left_out_count integer,
  -- The files made: name, rows, size in bytes and SHA-256 of each.
  files jsonb check (files is null or (jsonb_typeof(files) = 'array' and pg_column_size(files) < 4000)),
  files_deleted_at timestamptz,
  files_deleted_reason text check (files_deleted_reason in ('expired', 'export_deleted', 'metric_deleted', 'metric_archived', 'not_visible', 'workspace_closed', 'key_changed')),
  unique (export_id, number),
  -- A due time is run once, however many callers ask at the same moment.
  unique (export_id, due_at)
);
create index export_runs_workspace_idx on export_runs (workspace_id, created_at desc);
create index export_runs_live_idx on export_runs (expires_at) where files_deleted_at is null;

-- The Metrics a run's files hold (the Workspace's own or Offered ones: no foreign key, a deleted Metric must still be found),
-- and with `exported` false those their values are worked out from: formula inputs and the parts of Totals.
create table export_run_metrics (
  run_id uuid not null references export_runs(id) on delete cascade,
  metric_id integer not null,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  exported boolean not null default true,
  primary key (run_id, metric_id)
);
create index export_run_metrics_metric_idx on export_run_metrics (metric_id);
create index export_run_metrics_workspace_idx on export_run_metrics (workspace_id);

create table export_run_chunks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references export_runs(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  file text not null check (file ~ '^(values|metrics)\.(csv|json)$|^manifest\.json$'),
  seq integer not null check (seq >= 0),
  -- Sealed with the Workspace Key where the Installation seals, bound to the Workspace, the run, the file and the place in it.
  content text not null,
  unique (run_id, file, seq)
);
create index export_run_chunks_workspace_idx on export_run_chunks (workspace_id);

do $$
declare t text;
begin
  foreach t in array array['export_runs', 'export_run_metrics', 'export_run_chunks'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on %I to service_role', t);
    perform attach_demo_guard(t);
    insert into demo_closed_tables (table_name, reason) values (t, 'The demo makes no files.') on conflict do nothing;
    execute format('create trigger practice_refuses before insert or update on %I for each row execute function practice_refuses()', t);
  end loop;
end $$;

insert into person_references (table_name, column_name, treatment, erasing) values ('export_runs', 'started_by', 'erased', 'value') on conflict do nothing;

-- Takes the next run of a Scheduled Export. The export's row is locked, so two callers never take the same number or due
-- time, and Run now never runs beside another run of the same export.
create function claim_export_run(p_workspace uuid, p_export uuid, p_due timestamptz, p_by text, p_expires timestamptz, p_per_hour integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e scheduled_exports%rowtype; r export_runs%rowtype;
begin
  select * into e from scheduled_exports where id = p_export and workspace_id = p_workspace for update;
  if not found then return jsonb_build_object('why', 'gone'); end if;
  if p_due is not null then
    if exists (select 1 from export_runs where export_id = p_export and due_at = p_due) then return jsonb_build_object('why', 'done'); end if;
  else
    if exists (select 1 from export_runs where export_id = p_export and status = 'running' and created_at > now() - interval '30 minutes') then return jsonb_build_object('why', 'busy'); end if;
    if (select count(*) from export_runs where workspace_id = p_workspace and due_at is null and created_at > now() - interval '1 hour') >= p_per_hour then return jsonb_build_object('why', 'limit'); end if;
  end if;
  insert into export_runs (workspace_id, export_id, export_name, number, started_by, due_at, format, expires_at)
    values (p_workspace, p_export, e.name, coalesce((select max(number) from export_runs where export_id = p_export), 0) + 1, p_by, p_due, e.format, p_expires)
    returning * into r;
  return jsonb_build_object('id', r.id, 'number', r.number, 'created_at', r.created_at);
end $$;

-- When each period's value of these Metrics was last recorded, as [metric, period, time]: times only, one row per period.
create function export_last_changed(p_workspace uuid, p_metric_ids integer[]) returns jsonb
language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_array(metric_id, period_start, at)), '[]'::jsonb) from (
    select metric_id, period_start, max(created_at) as at from observations
     where workspace_id = p_workspace and metric_id = any(p_metric_ids) group by metric_id, period_start
  ) x
$$;

-- Deletes the files of these runs; the runs' rows stay and say why.
create function drop_export_files(p_runs uuid[], p_reason text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_runs is null then return; end if;
  delete from export_run_chunks where run_id = any(p_runs);
  update export_runs set files_deleted_at = now(), files_deleted_reason = p_reason where id = any(p_runs) and files_deleted_at is null;
end $$;

create function export_runs_holding(p_metric integer, p_workspace uuid) returns uuid[]
language sql security definer set search_path = public as $$
  select array_agg(r.id) from export_runs r join export_run_metrics m on m.run_id = r.id
   where m.metric_id = p_metric and r.files_deleted_at is null and (p_workspace is null or r.workspace_id = p_workspace)
$$;

create function export_files_on_export_deleted() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform drop_export_files((select array_agg(id) from export_runs where export_id = old.id and files_deleted_at is null), 'export_deleted');
  return old;
end $$;
create trigger export_files_go after delete on scheduled_exports for each row execute function export_files_on_export_deleted();

create function export_files_on_metric() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform drop_export_files(export_runs_holding(old.id, null), 'metric_deleted');
  elsif old.archived_at is null and new.archived_at is not null then perform drop_export_files(export_runs_holding(new.id, null), 'metric_archived');
  end if;
  return null;
end $$;
create trigger export_files_go after delete or update of archived_at on metrics for each row execute function export_files_on_metric();

-- A Metric the Everyone Group no longer has a Share of; and, for one a run's values are worked out from, an Editor Share
-- taken away (a Derived Metric is given out only while its owner may edit its inputs, ADR 0009).
create function export_files_on_share() returns trigger language plpgsql security definer set search_path = public as $$
declare still boolean;
begin
  if old.object_type <> 'metric' or not exists (select 1 from export_run_metrics where metric_id = old.object_id) then return null; end if;
  if old.group_id is not null and not exists (select 1 from shares s join groups g on g.id = s.group_id where s.object_type = 'metric' and s.object_id = old.object_id and g.everyone) then
    perform drop_export_files(export_runs_holding(old.object_id, old.workspace_id), 'not_visible');
  end if;
  if old.role = 'editor' then
    still := false;
    if tg_op = 'UPDATE' then still := new.role = old.role and new.user_id is not distinct from old.user_id and new.group_id is not distinct from old.group_id and new.object_id = old.object_id; end if;
    if not still then
      perform drop_export_files((select array_agg(r.id) from export_runs r join export_run_metrics m on m.run_id = r.id
        where m.metric_id = old.object_id and not m.exported and r.workspace_id = old.workspace_id and r.files_deleted_at is null), 'not_visible');
    end if;
  end if;
  return null;
end $$;
create trigger export_files_go after delete or update on shares for each row execute function export_files_on_share();

-- A Total that is closed again: what was written from parts not every Member sees goes.
create function export_files_on_total_closed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform drop_export_files(export_runs_holding(new.id, new.workspace_id), 'not_visible');
  return null;
end $$;
create trigger export_files_go_closed after update on metrics for each row
  when (old.total_opened_at is not null and new.total_opened_at is null) execute function export_files_on_total_closed();

create function export_files_on_offer() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then perform drop_export_files(export_runs_holding(old.metric_id, old.target_workspace_id), 'not_visible');
  elsif new.withdrawn_at is not null or not new.beyond_members then perform drop_export_files(export_runs_holding(new.metric_id, new.target_workspace_id), 'not_visible');
  end if;
  return null;
end $$;
create trigger export_files_go after delete or update of withdrawn_at, beyond_members on offers for each row execute function export_files_on_offer();

create function export_files_on_closed() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.closed_by_admin_at is not null or new.closed_because is not null or new.trial_closed_at is not null then
    perform drop_export_files((select array_agg(id) from export_runs where workspace_id = new.id and files_deleted_at is null), 'workspace_closed');
  end if;
  return null;
end $$;
create trigger export_files_go after update of closed_by_admin_at, closed_because, trial_closed_at on workspaces for each row execute function export_files_on_closed();

-- A destroyed Workspace Key leaves what it sealed unreadable: the files are removed with it.
create function export_files_on_key_gone() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform drop_export_files((select array_agg(id) from export_runs where workspace_id = old.workspace_id and files_deleted_at is null), 'key_changed');
  return null;
end $$;
create trigger export_files_go after delete on workspace_keys for each row execute function export_files_on_key_gone();

do $$
declare f text;
begin
  foreach f in array array['claim_export_run(uuid, uuid, timestamptz, text, timestamptz, integer)', 'drop_export_files(uuid[], text)', 'export_runs_holding(integer, uuid)',
    'export_files_on_export_deleted()', 'export_files_on_metric()', 'export_files_on_share()', 'export_files_on_offer()', 'export_files_on_closed()', 'export_files_on_key_gone()', 'export_files_on_total_closed()', 'export_last_changed(uuid, integer[])'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
