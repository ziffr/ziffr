-- webhook_events_once (spec 0148) only counts what was told once; no visitor of the demo writes it.
-- It has to be on one of the demo's two lists (spec 0051).
insert into demo_closed_tables (table_name, reason) values ('webhook_events_once', 'Webhooks are not for the demo')
on conflict do nothing;

-- Erasing a person (spec 0071) empties who a queued or sent Webhook message was about.
insert into person_references (table_name, column_name, treatment, erasing) values ('webhook_sends', 'person_id', 'erased', 'value')
on conflict do nothing;
