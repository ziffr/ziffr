-- Webhooks along a Metric's journey (GLOSSARY: Webhook; spec 0148): the new events a send may carry, what a send row says
-- about them, the Workflow and Metric filter of a Workspace Webhook, and the marks behind "once". Add-only: no Webhook's
-- chosen events change, so nothing new is heard until someone chooses it.

-- A Webhook may now choose more events than the old cap of 20.
alter table webhooks drop constraint if exists webhooks_events_check;
alter table webhooks add constraint webhooks_events_check check (cardinality(events) <= 40);

-- The filter of a Workspace Webhook: nothing chosen means all. A Personal Webhook has its picked Metrics instead.
alter table webhooks add column only_workflow_ids bigint[] not null default '{}';
alter table webhooks add column only_metric_ids integer[] not null default '{}';
alter table webhooks add constraint webhooks_only_check check (
  cardinality(only_workflow_ids) <= 100 and cardinality(only_metric_ids) <= 100
  and (owner_id is null or (cardinality(only_workflow_ids) = 0 and cardinality(only_metric_ids) = 0)));

alter table webhook_sends drop constraint if exists webhook_sends_type_check;
alter table webhook_sends add constraint webhook_sends_type_check check (type in (
  'ping', 'action.created', 'action.updated', 'action.answered', 'action.done',
  'value.asked', 'value.reminded', 'value.missing', 'value.submitted', 'value.recorded', 'value.unusual',
  'value.approval_requested', 'value.approved', 'value.sent_back', 'value.corrected', 'correction.proposed',
  'value.published', 'value.locked', 'value.unlocked', 'period.finished', 'snapshot.sent', 'alert.fired',
  'export.ready', 'export.failed'));

-- Who an event is about (the person asked, or who or which Feed sent the value) and whether it then waited.
alter table webhook_sends add column person_id text references profiles(id) on delete set null;
alter table webhook_sends add column waiting boolean;
-- A test sample of one event: its message is made up and holds nothing of the Workspace.
alter table webhook_sends add column sample boolean not null default false;

-- What has been told once: send rows are pruned, so they cannot answer that.
create table webhook_events_once (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  key text not null check (char_length(key) <= 200),
  created_at timestamptz not null default now(),
  primary key (workspace_id, key)
);
alter table webhook_events_once enable row level security;
select attach_demo_guard('webhook_events_once');
