-- The "Call a Webhook" Workflow step and its `workflow.step` event (spec 0148; GLOSSARY: Webhook). A send row may carry
-- the new type, and the once-per-period claim of workflow_step_runs gains the kind `call_webhook`. Add-only.
alter table webhook_sends drop constraint if exists webhook_sends_type_check;
alter table webhook_sends add constraint webhook_sends_type_check check (type in (
  'ping', 'action.created', 'action.updated', 'action.answered', 'action.done',
  'value.asked', 'value.reminded', 'value.missing', 'value.submitted', 'value.recorded', 'value.unusual',
  'value.approval_requested', 'value.approved', 'value.sent_back', 'value.corrected', 'correction.proposed',
  'value.published', 'value.locked', 'value.unlocked', 'period.finished', 'snapshot.sent', 'workflow.step', 'alert.fired',
  'export.ready', 'export.failed'));

alter table workflow_step_runs drop constraint workflow_step_runs_kind_check;
alter table workflow_step_runs add constraint workflow_step_runs_kind_check
  check (kind in ('checklist', 'paused', 'task_step', 'send_snapshot', 'snapshot_note', 'call_webhook'));

create or replace function claim_workflow_step(p_workspace uuid, p_workflow int, p_step text, p_period date, p_kind text)
returns bigint language plpgsql security definer set search_path = public as $$
declare run_id bigint;
begin
  if p_kind not in ('checklist', 'paused', 'task_step', 'send_snapshot', 'snapshot_note', 'call_webhook') then return null; end if;
  if not exists (select 1 from workflows where id = p_workflow and workspace_id = p_workspace) then return null; end if;
  insert into workflow_step_runs (workspace_id, workflow_id, step_id, period_start, kind)
    values (p_workspace, p_workflow, p_step, p_period, p_kind)
    on conflict (workflow_id, step_id, period_start) do nothing
    returning id into run_id;
  return run_id;
end $$;
revoke execute on function claim_workflow_step(uuid, int, text, date, text) from public, anon, authenticated;
grant execute on function claim_workflow_step(uuid, int, text, date, text) to service_role;
