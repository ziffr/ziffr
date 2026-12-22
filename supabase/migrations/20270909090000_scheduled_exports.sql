-- Scheduled Exports (GLOSSARY: Scheduled Export; spec 0132, ticket 1, #3515): the definition only. What a Workspace writes to
-- files, when and in which format. Destinations, logins, runs and files have tables of their own, later.

create table scheduled_exports (
  id uuid primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_by text references profiles(id) on delete set null,
  schedule jsonb not null check (jsonb_typeof(schedule) = 'object' and pg_column_size(schedule) < 1000),
  schedule_time_zone text not null check (char_length(schedule_time_zone) between 1 and 100),
  format text not null check (format in ('csv', 'json')),
  -- A Webhook of the same Workspace (the functions below check it); gone with the Webhook.
  webhook_id uuid references webhooks(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index scheduled_exports_workspace_idx on scheduled_exports (workspace_id);
create index scheduled_exports_webhook_idx on scheduled_exports (webhook_id);

-- The chosen Metrics: the Workspace's own, or Offered Metrics (another Workspace's id). Visibility is judged again at each run.
create table scheduled_export_metrics (
  export_id uuid not null references scheduled_exports(id) on delete cascade,
  metric_id integer not null references metrics(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  primary key (export_id, metric_id)
);
create index scheduled_export_metrics_metric_idx on scheduled_export_metrics (metric_id);
create index scheduled_export_metrics_workspace_idx on scheduled_export_metrics (workspace_id);

-- The chosen Tags, resolved to Metrics at each run.
create table scheduled_export_tags (
  export_id uuid not null references scheduled_exports(id) on delete cascade,
  tag_id uuid not null references tags(id) on delete cascade,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  primary key (export_id, tag_id)
);
create index scheduled_export_tags_tag_idx on scheduled_export_tags (tag_id);
create index scheduled_export_tags_workspace_idx on scheduled_export_tags (workspace_id);

alter table scheduled_exports enable row level security;
alter table scheduled_export_metrics enable row level security;
alter table scheduled_export_tags enable row level security;
revoke all on scheduled_exports, scheduled_export_metrics, scheduled_export_tags from public, anon, authenticated;
grant select, insert, update, delete on scheduled_exports, scheduled_export_metrics, scheduled_export_tags to service_role;

-- Never in the demo, and not in a Practice Workspace: files are a way out.
select attach_demo_guard('scheduled_exports');
select attach_demo_guard('scheduled_export_metrics');
select attach_demo_guard('scheduled_export_tags');
insert into demo_closed_tables (table_name, reason) values
  ('scheduled_exports', 'writes files that leave the Workspace'),
  ('scheduled_export_metrics', 'part of a Scheduled Export'),
  ('scheduled_export_tags', 'part of a Scheduled Export')
on conflict do nothing;
create trigger practice_refuses before insert or update on scheduled_exports for each row execute function practice_refuses();
create trigger practice_refuses before insert or update on scheduled_export_metrics for each row execute function practice_refuses();
create trigger practice_refuses before insert or update on scheduled_export_tags for each row execute function practice_refuses();

insert into person_references (table_name, column_name, treatment, erasing) values
  ('scheduled_exports', 'created_by', 'erased', 'value')
on conflict do nothing;

-- Writes the chosen Metrics and Tags of one export. A Tag of another Workspace is left out here too.
create function set_scheduled_export_selection(p_workspace uuid, p_id uuid, p_metrics integer[], p_tags uuid[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from scheduled_export_metrics where export_id = p_id and workspace_id = p_workspace;
  delete from scheduled_export_tags where export_id = p_id and workspace_id = p_workspace;
  insert into scheduled_export_metrics (export_id, metric_id, workspace_id)
    select p_id, m.id, p_workspace from metrics m where m.id = any(p_metrics);
  insert into scheduled_export_tags (export_id, tag_id, workspace_id)
    select p_id, t.id, p_workspace from tags t where t.workspace_id = p_workspace and t.id = any(p_tags);
end $$;

-- One lock per Workspace, so requests at once cannot pass the limit together: 'ok', 'limit' or 'missing' (the Webhook).
create function create_scheduled_export(p_workspace uuid, p_id uuid, p_name text, p_created_by text, p_schedule jsonb,
  p_zone text, p_format text, p_webhook uuid, p_metrics integer[], p_tags uuid[], p_max integer) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('scheduled_exports:' || p_workspace::text));
  if p_webhook is not null then
    perform 1 from webhooks where id = p_webhook and workspace_id = p_workspace and owner_id is null for share;
    if not found then return 'missing'; end if;
  end if;
  if (select count(*) from scheduled_exports where workspace_id = p_workspace) >= p_max then return 'limit'; end if;
  insert into scheduled_exports (id, workspace_id, name, created_by, schedule, schedule_time_zone, format, webhook_id)
    values (p_id, p_workspace, p_name, p_created_by, p_schedule, p_zone, p_format, p_webhook);
  perform set_scheduled_export_selection(p_workspace, p_id, p_metrics, p_tags);
  return 'ok';
end $$;

-- 'ok', 'gone' (the export) or 'missing' (the Webhook).
create function update_scheduled_export(p_workspace uuid, p_id uuid, p_name text, p_schedule jsonb, p_zone text,
  p_format text, p_webhook uuid, p_metrics integer[], p_tags uuid[]) returns text
language plpgsql security definer set search_path = public as $$
begin
  if p_webhook is not null then
    perform 1 from webhooks where id = p_webhook and workspace_id = p_workspace and owner_id is null for share;
    if not found then return 'missing'; end if;
  end if;
  update scheduled_exports set name = p_name, schedule = p_schedule, schedule_time_zone = p_zone, format = p_format,
    webhook_id = p_webhook, updated_at = now() where id = p_id and workspace_id = p_workspace;
  if not found then return 'gone'; end if;
  perform set_scheduled_export_selection(p_workspace, p_id, p_metrics, p_tags);
  return 'ok';
end $$;

revoke execute on function set_scheduled_export_selection(uuid, uuid, integer[], uuid[]) from public, anon, authenticated;
revoke execute on function create_scheduled_export(uuid, uuid, text, text, jsonb, text, text, uuid, integer[], uuid[], integer) from public, anon, authenticated;
revoke execute on function update_scheduled_export(uuid, uuid, text, jsonb, text, text, uuid, integer[], uuid[]) from public, anon, authenticated;
grant execute on function create_scheduled_export(uuid, uuid, text, text, jsonb, text, text, uuid, integer[], uuid[], integer) to service_role;
grant execute on function update_scheduled_export(uuid, uuid, text, jsonb, text, text, uuid, integer[], uuid[]) to service_role;

-- As before, and a Scheduled Export that chose the first Tag chooses the one it was merged into.
create or replace function merge_tags(p_ws uuid, p_from uuid, p_into uuid) returns text
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from metrics where workspace_id = p_ws and id in (select metric_id from metric_tags where tag_id = p_from and workspace_id = p_ws) order by id for key share;
  perform pg_advisory_xact_lock(hashtext('tags:' || p_ws::text));
  if p_from = p_into or (select count(*) from tags where workspace_id = p_ws and id in (p_from, p_into)) <> 2 then return 'missing'; end if;
  -- A Metric that got the first Tag between the read above and the lock is held too, before anything is written.
  perform 1 from metrics where workspace_id = p_ws and id in (select metric_id from metric_tags where tag_id = p_from and workspace_id = p_ws) order by id for key share;
  insert into metric_tags (metric_id, tag_id, workspace_id) select metric_id, p_into, p_ws from metric_tags where tag_id = p_from and workspace_id = p_ws on conflict do nothing;
  insert into scheduled_export_tags (export_id, tag_id, workspace_id) select export_id, p_into, p_ws from scheduled_export_tags where tag_id = p_from and workspace_id = p_ws on conflict do nothing;
  delete from tags where id = p_from and workspace_id = p_ws;
  return 'ok';
end $$;
