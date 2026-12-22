-- How often a Feed's automation runs (spec 0130, decision 2): a setting of the Feed, written into the file a person downloads. Add-only:
-- two nullable columns on feeds. schedule is null until someone sets it, which reads as the default (once a day at 06:00); schedule_time_zone
-- is null until set, which reads as the Workspace's time zone. The shape is checked by the core (setFeedSchedule); the database only keeps it an object.
-- No demo rows are touched, so ziffr.demo_seed stays off.
alter table feeds add column schedule jsonb check (schedule is null or jsonb_typeof(schedule) = 'object');
alter table feeds add column schedule_time_zone text check (schedule_time_zone is null or length(schedule_time_zone) <= 64);
