-- Spec 0132, ticket #3517 (GLOSSARY: Scheduled Export, Export Run, Access Key): an Access Key may fetch the runs of one
-- Scheduled Export through the API.
-- access_keys.export_id names that export. No foreign key: deleting the export must not delete the key or its Access Log;
-- every use looks the export up again in the key's Workspace, so such a key then reads nothing.
alter table access_keys add column export_id uuid;
alter table access_keys add constraint access_keys_exports_read_names_one check ((export_id is not null) = ('exports:read' = any (scopes)));
-- For programs only, never an assistant's connection (the same union as 20270329100000 plus exports:read).
alter table access_keys drop constraint access_keys_assistant_never_approves;
alter table access_keys add constraint access_keys_assistant_never_approves check (kind = 'program' or not (scopes && array['values:approve', 'view-links:write', 'usage:read', 'workflows:people', 'shares:write', 'groups:write', 'people:write', 'tags:write', 'feeds:write', 'workflows:run', 'exports:read']));
-- When a program first fetched a file of the run with such a key; null while none has.
alter table export_runs add column fetched_at timestamptz;
