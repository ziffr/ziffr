-- Starting a Workflow by a Webhook call (spec 0149; GLOSSARY: Webhook, Workflow). Which Workspace Webhooks may start a
-- Workflow: no row means off. A table of its own, not part of the Workflow's steps, so that no template, Pack, import,
-- version, copy or key that writes a Workflow can switch it on. Only the core writes it, for a signed-in Owner or Admin.
create table workflow_webhook_starts (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  workflow_id int not null references workflows(id) on delete cascade,
  webhook_id uuid not null references webhooks(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (workflow_id, webhook_id)
);
create index workflow_webhook_starts_webhook_idx on workflow_webhook_starts (webhook_id);
alter table workflow_webhook_starts enable row level security;
select attach_demo_guard('workflow_webhook_starts');

-- Claims a Workflow's day for a start by a Webhook: the same once-a-day claim Run now takes. A Workflow without an
-- Asking Schedule belongs to the Workspace's daily run, so it is not claimed once that run has the day.
create or replace function claim_workflow_start(p_workspace uuid, p_workflow int, p_day date, p_scheduled boolean)
returns bigint language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('workflow-start:' || p_workspace::text));
  if not p_scheduled and exists (select 1 from workflow_runs where workspace_id = p_workspace and day >= p_day) then return null; end if;
  return claim_workflow_asking_day(p_workspace, p_workflow, p_day, 'manual');
end $$;
revoke execute on function claim_workflow_start(uuid, int, date, boolean) from public, anon, authenticated;
grant execute on function claim_workflow_start(uuid, int, date, boolean) to service_role;

-- The Workflows that ran on their own claim on a day, which the Workspace's daily run then leaves alone. Behind the same
-- lock as the claim above, so of a start and a daily run at the same moment one always sees the other.
create or replace function workflows_claimed_on(p_workspace uuid, p_day date)
returns setof int language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('workflow-start:' || p_workspace::text));
  return query select workflow_id from workflow_asking_runs where workspace_id = p_workspace and day = p_day and state in ('running', 'done');
end $$;
revoke execute on function workflows_claimed_on(uuid, date) from public, anon, authenticated;
grant execute on function workflows_claimed_on(uuid, date) to service_role;
