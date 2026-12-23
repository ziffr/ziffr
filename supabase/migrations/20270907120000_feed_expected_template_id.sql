-- Which template a Feed's latest download was made from (spec 0130, ticket 5, "Check my setup"): the check compares a
-- Metric's figure with the figures that template reads. The id is a shipped template's id (a short fixed word), never a file,
-- key or address. Null for rows made before this column and for downloads of a template that reads no figures. Adds only.
alter table feed_expected_metrics add column template_id text check (template_id is null or char_length(template_id) <= 60);
