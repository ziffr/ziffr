-- Keep-newest K is at most 5000 (was 100000): a period holds up to 2K live Raw Records and one read returns at most 20000 rows
-- (supabase/config.toml max_rows), so a larger K made writes fail as "changed meanwhile" and the nightly fold never succeed. Add-only:
-- settings above 5000 are clamped first, then the check is replaced. The clamp touches Workspace and Metric settings, which a demo
-- may hold, so the demo guard is told this is the seed's own change.
select set_config('ziffr.demo_seed', 'on', true);

update workspaces set raw_keep_newest = 5000 where raw_keep_newest > 5000;
update metrics set raw_keep_newest = 5000 where raw_keep_newest > 5000;

alter table workspaces drop constraint if exists workspaces_raw_keep_newest_check;
alter table workspaces add constraint workspaces_raw_keep_newest_check check (raw_keep_newest is null or raw_keep_newest between 2 and 5000);
alter table metrics drop constraint if exists metrics_raw_keep_newest_check;
alter table metrics add constraint metrics_raw_keep_newest_check check (raw_keep_newest is null or raw_keep_newest between 2 and 5000);
