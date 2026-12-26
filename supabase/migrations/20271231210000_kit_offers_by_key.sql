-- Kit Offers sent with an Access Key (GLOSSARY: Kit Offer, Access Key; spec 0005 partner kits, ticket T8): a repository pushes a
-- kit into its own Workspace with a key of the scope kits:offer, which may do nothing else; an Owner or Admin accepts it in the
-- app. An offer comes from a Kit Connection or from a key of the same Workspace, never both, never neither. Additive.
alter table access_keys add constraint access_keys_id_workspace unique (id, workspace_id);

alter table access_keys add constraint access_keys_kits_offer_alone check (not ('kits:offer' = any (scopes)) or cardinality(scopes) = 1);
-- For programs only, never an assistant's connection (the same union as 20271201100000 plus kits:offer).
alter table access_keys drop constraint access_keys_assistant_never_approves;
alter table access_keys add constraint access_keys_assistant_never_approves check (kind = 'program' or not (scopes && array['values:approve', 'view-links:write', 'usage:read', 'workflows:people', 'shares:write', 'groups:write', 'people:write', 'tags:write', 'feeds:write', 'workflows:run', 'exports:read', 'kits:offer']));

alter table kit_offers alter column connection_id drop not null;
alter table kit_offers add column access_key_id bigint;
alter table kit_offers add constraint kit_offers_access_key foreign key (access_key_id, workspace_id) references access_keys (id, workspace_id) on delete cascade;
alter table kit_offers add constraint kit_offers_one_sender check ((connection_id is null) <> (access_key_id is null));
create unique index kit_offers_one_open_by_key on kit_offers (workspace_id, pack_id) where state = 'open' and access_key_id is not null;
create index kit_offers_access_key on kit_offers (access_key_id) where access_key_id is not null;
