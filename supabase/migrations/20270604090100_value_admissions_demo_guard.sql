-- Daily value limit: the demo guard for value_admissions (every table with a workspace_id has one).
-- The demo is never counted by admission, so the guard only refuses writes to demo rows.
select attach_demo_guard('value_admissions');
