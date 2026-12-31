-- 20271294000000_feed_runs rebuilt the send-type check from a list without `workflow.step` (spec 0148; GLOSSARY:
-- Webhook), so a "Call a Webhook" step could queue nothing. This is the whole list: both events together.
alter table webhook_sends drop constraint if exists webhook_sends_type_check;
alter table webhook_sends add constraint webhook_sends_type_check check (type in (
  'ping', 'action.created', 'action.updated', 'action.answered', 'action.done',
  'value.asked', 'value.reminded', 'value.missing', 'value.submitted', 'value.recorded', 'value.unusual',
  'value.approval_requested', 'value.approved', 'value.sent_back', 'value.corrected', 'correction.proposed',
  'value.published', 'value.locked', 'value.unlocked', 'period.finished', 'snapshot.sent', 'workflow.step', 'alert.fired',
  'export.ready', 'export.failed', 'value.update_requested'));
