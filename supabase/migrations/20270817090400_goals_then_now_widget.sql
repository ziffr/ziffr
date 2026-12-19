-- The Then and now widget (spec 0124, ticket 7): the database only learns the new view's name; no row read or changed, no new table.
-- The list of allowed names is the one of the latest migration (goals_overview_widget) plus 'goals-then-now'; whoever merges later keeps every name already in it
-- (the other widgets of spec 0124 add theirs the same way).
alter table widgets drop constraint widgets_template_check;
alter table widgets add constraint widgets_template_check check (template in ('number','line','bars','gauge','table','forecast','correlation','matrix','drivers','scoreboard','progress','bullet','stacked','pareto','slope','running-total','bump','heatmap','histogram','control','funnel','cohort','ranked','share','pictogram','story-line','story','canvas','note','design','analysis','goal','goals-overview','goals-below-target','goals-changes','goals-check-ins','goals-then-now'));
