-- Where a Feed's template reads from (the sheet and its tab, the workbook, the table): kept with the Feed, like its schedule, so a new
-- download of the file fills them in again and "Check my setup" can say what is still missing. An object keyed by the template's id, each
-- holding the template's own few text settings (checked by the core, never a key or a login). Add-only: one nullable column on feeds.
-- No demo rows are touched, so ziffr.demo_seed stays off.
alter table feeds add column template_settings jsonb check (template_settings is null or jsonb_typeof(template_settings) = 'object');
