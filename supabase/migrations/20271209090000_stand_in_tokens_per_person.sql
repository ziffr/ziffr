-- A Stand-in is asked in an absent person's place by a Token of its own (GLOSSARY: Token, Stand-in; ticket #3652): one a
-- Metric, person and whom they stand in for. One Token a Metric and person made that insert fail when the Stand-in also
-- submits the Metric or stands in for a second person, and nobody was asked. A Token keeps saying for whom it is, so a
-- person's own link never records for someone else and each Stand-in Token ends on its own.
alter table tokens drop constraint tokens_metric_id_submitter_id_key;
create unique index tokens_own_one on tokens (metric_id, submitter_id) where stands_in_for is null;
create unique index tokens_stand_in_one on tokens (metric_id, submitter_id, stands_in_for) where stands_in_for is not null;
-- The plain lookup by Metric and person the dropped constraint also served.
create index tokens_metric_submitter_idx on tokens (metric_id, submitter_id);
