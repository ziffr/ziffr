-- The Cohort Grid widget ("By start period", spec 0117): the database only learns the new view's name; no row read or changed, no new table.
-- The list of allowed names is the one of the latest migration plus 'cohort'; whoever merges later keeps every name already in it.
alter table widgets drop constraint widgets_template_check;
alter table widgets add constraint widgets_template_check check (template in ('number','line','bars','gauge','table','forecast','correlation','matrix','drivers','scoreboard','progress','bullet','stacked','pareto','slope','running-total','bump','heatmap','histogram','control','funnel','cohort','ranked','share','pictogram','story-line','story','canvas','note','design','analysis'));
