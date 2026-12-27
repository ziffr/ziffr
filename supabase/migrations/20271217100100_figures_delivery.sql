-- Which Metrics a queued Figures Message holds (spec 0134, section 6; GLOSSARY: Figures Message, Delivery): read again as it
-- leaves. No foreign key on purpose: the id of a deleted Metric has to remain, so the message is not sent.
alter table public.deliveries add column figures_metrics bigint[];
