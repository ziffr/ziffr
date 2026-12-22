-- The two new Tell tables carry a workspace_id, so the demo's read-only guard covers them like the other Tell tables.
select attach_demo_guard('tell_claims');
select attach_demo_guard('tell_message_rows');
