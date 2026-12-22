-- Spec 0132, ticket #3517 (GLOSSARY: Scheduled Export, Access Key): a key with exports:read holds no other scope, since it
-- is handed to other systems.
alter table access_keys add constraint access_keys_exports_read_alone check (not ('exports:read' = any (scopes)) or cardinality(scopes) = 1);
