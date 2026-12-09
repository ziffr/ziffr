-- Deleting values (Retention, bulk delete, erasing a person) was slow on big Workspaces:
-- every deleted observation fires the foreign keys intake_log.observation_id (set null) and
-- delivery_approvals.observation_id (cascade), and neither column had an index, so each
-- deleted value scanned the whole table (324 s for 4,400 values at 1M log rows).
-- observation_history is read by observation_id in record_value and the undo functions
-- (max(id) per observation); (observation_id, id) answers that from the index alone.
-- Plain create index: migrations run in a transaction. On a very large table, build these
-- by hand with create index concurrently before upgrading; "if not exists" then skips them.
create index if not exists intake_log_observation_id_idx on intake_log (observation_id) where observation_id is not null;
create index if not exists delivery_approvals_observation_id_idx on delivery_approvals (observation_id);
create index if not exists observation_history_observation_id_idx on observation_history (observation_id, id);
