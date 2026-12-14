-- Metric Set (issue #2845; GLOSSARY: Metric Set): the limit of 50 counts what one person sees. Entries hidden from them
-- are kept besides, so a place in the set can be higher than 49. The core holds the limit (`saveMetricSet`).
alter table dashboard_metrics drop constraint dashboard_metrics_position_check;
alter table dashboard_metrics add constraint dashboard_metrics_position_check check (position >= 0);
