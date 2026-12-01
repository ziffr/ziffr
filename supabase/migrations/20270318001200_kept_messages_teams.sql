-- Quick add on Microsoft Teams (spec 0077, ticket #1553): a Kept Message may have come that way too.
alter table kept_messages drop constraint kept_messages_way_check;
alter table kept_messages add constraint kept_messages_way_check check (way in ('slack', 'telegram', 'teams', 'mail', 'web_form'));
