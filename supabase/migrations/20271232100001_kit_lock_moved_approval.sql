-- A Locked Kit's waiting Approval is moved to nobody (spec 0006): the core refuses it (moveApproval), and this holds it
-- in the database too. Emptying the reference stays possible, so a removal is never blocked.
create trigger kit_guard_moved before update of approval_action_id on period_states
  for each row when (new.approval_action_id is not null and new.approval_action_id is distinct from old.approval_action_id)
  execute function kit_guard_metric_rows();
