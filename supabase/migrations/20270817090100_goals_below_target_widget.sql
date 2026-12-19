-- The Below target widget (spec 0124, ticket 5): the database only learns the new view's name; no row read or changed, no new table.
-- The list of allowed names is the one of the latest migration (20270816090000_goals_overview_widget.sql) plus 'goals-below-target'; whoever merges later keeps every name
-- already in it (the other widgets of spec 0124 add theirs the same way, in versions 20270817090000 and 20270817090200).
alter table widgets drop constraint widgets_template_check;
alter table widgets add constraint widgets_template_check check (template in ('number','line','bars','gauge','table','forecast','correlation','matrix','drivers','scoreboard','progress','bullet','stacked','pareto','slope','running-total','bump','heatmap','histogram','control','funnel','cohort','ranked','share','pictogram','story-line','story','canvas','note','design','analysis','goal','goals-overview','goals-below-target'));
