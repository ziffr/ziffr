-- Ticket #1730: the scope workflows:run (running a Workflow now through the API sends Prompts to people) is for programs'
-- keys only; an assistant's connection never holds it. The core already refuses it where connections are made; this is the
-- database backstop, the same union of key-only scopes as 20270327110000 plus workflows:run.
alter table access_keys drop constraint access_keys_assistant_never_approves;
alter table access_keys add constraint access_keys_assistant_never_approves check (kind = 'program' or not (scopes && array['values:approve', 'view-links:write', 'usage:read', 'workflows:people', 'shares:write', 'groups:write', 'people:write', 'tags:write', 'feeds:write', 'workflows:run']));
