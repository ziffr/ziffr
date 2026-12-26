-- Who has which version (spec 0005): the names a kit's own items carry, kept with the offer after its file is dropped, so the
-- partner's overview names items in the kit's words and never reads a name from the client's Workspace. Additive.
alter table kit_offers add column item_names jsonb check (octet_length(item_names::text) <= 300000);
