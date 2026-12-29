-- The key the Count Number of the Marketplace's daily message is derived with (spec 0070; GLOSSARY: Count Number): random,
-- made here, sent nowhere. Without it nobody who knows the Installation ID (a License names it) can find that
-- Installation in the count. A restore keeps it, so copies count as one. The table has no browser access already.
alter table marketplace_connection add column count_key text not null
  default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') check (length(count_key) = 64);
