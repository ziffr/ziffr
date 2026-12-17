-- The Goal tile widget (spec 0122, slice 3): the database only learns the new view's name; no row read or changed, no new table.
-- The list of allowed names is the one of the latest migration plus 'goal'; whoever merges later keeps every name already in it.
alter table widgets drop constraint widgets_template_check;
alter table widgets add constraint widgets_template_check check (template in ('number','line','bars','gauge','table','forecast','correlation','matrix','drivers','scoreboard','progress','bullet','stacked','pareto','slope','running-total','bump','heatmap','histogram','control','funnel','cohort','ranked','share','pictogram','story-line','story','canvas','note','design','analysis','goal'));
