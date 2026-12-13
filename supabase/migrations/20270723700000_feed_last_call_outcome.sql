-- What a Feed's last call came to (spec 0110, ticket 9): unchanged (State mode: every set was the one the Feed sent before), changed
-- (something was recorded, awaited Approval or went to the Metric's owner as a Correction) or refused (every item was refused).
-- Words only, never a value: the Feed page shows it to the Workspace's Owners and Admins. Written by core when a batch ends; null until the
-- first call after this change. No new table, so nothing to classify for the demo (the demo has no Feed calls).
alter table feeds add column last_call_outcome text check (last_call_outcome in ('unchanged', 'changed', 'refused'));
