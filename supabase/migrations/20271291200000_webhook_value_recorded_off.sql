-- Spec 0148 (GLOSSARY: Webhook). A Workspace Webhook could tick value.recorded before this release, but it was never sent. It is
-- sent now, so the old tick would start handing out values nobody chose to receive: the tick is removed; it can be set again.
select set_config('ziffr.demo_seed', 'on', true);
update webhooks set events = array_remove(events, 'value.recorded') where owner_id is null and 'value.recorded' = any(events);
