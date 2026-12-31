-- The demo (spec 0051): which Workflow a Webhook may start is on the closed list, like Webhooks themselves (spec 0149).
insert into demo_closed_tables (table_name, reason)
values ('workflow_webhook_starts', 'Webhooks that start a Workflow: the demo makes and calls no Webhooks')
on conflict (table_name) do nothing;
