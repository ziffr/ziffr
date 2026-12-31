-- Where a Metric was meant to get its numbers from when it was made in the New metric steps (spec 0150; GLOSSARY: Metric):
-- its page offers "Connect it" while it has no value yet. Nothing else reads it; who may connect is decided by the core.
alter table public.metrics add column connect_way text check (connect_way in ('spreadsheet', 'system'));
