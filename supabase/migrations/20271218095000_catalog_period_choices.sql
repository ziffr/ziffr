-- A Metric Catalog entry carries how a period's value is made as one choice (GLOSSARY: In-period Aggregation), so it may
-- now say average, min or max, as a Pack can. A Metric itself keeps the four Submission Rules and holds those three in
-- in_period_aggregation.
alter table public.catalog_metrics drop constraint catalog_metrics_submission_rule_check;
alter table public.catalog_metrics add constraint catalog_metrics_submission_rule_check
  check (submission_rule in ('reject', 'overwrite', 'add', 'keep_both', 'average', 'min', 'max'));
