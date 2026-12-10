-- Pack Drafts and Offered Metrics (spec 0100; GLOSSARY: Pack Draft, Offer, Beyond members): a draft records, for each item taken from the Workspace,
-- the ids of the Offers it was made from, so that the Beyond members switch can be asked again from what the draft STORES (not from the thing the item
-- was taken from, which may have changed or gone). Ids only, by item key; never written into the Pack file. Not words, so not sealed.
-- Drafts made before this column existed carry none, and need none: until spec 0100 no draft could hold an Offered Metric (the strict check refused them).
alter table pack_drafts
  add column if not exists offered_ids jsonb not null default '{}' check (jsonb_typeof(offered_ids) = 'object' and octet_length(offered_ids::text) <= 100000);
