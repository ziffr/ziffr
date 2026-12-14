-- The control chart view (spec 0117, ticket #3075; GLOSSARY: Control chart): a Widget Template that draws one Metric's values
-- with its usual range as a band. The database only learns the new view's name; no row is read or changed, so the demo guard
-- has nothing to refuse. Other chart views of spec 0117 widen this list too: whoever merges later keeps every name already in it.
alter table widgets drop constraint widgets_template_check;
alter table widgets add constraint widgets_template_check
  check (template in ('number','line','bars','gauge','table','forecast','correlation','matrix','drivers','scoreboard','progress','bullet','stacked','pareto','slope','running-total','bump','heatmap','histogram','control','ranked','share','pictogram','story-line','story','canvas','note','design','analysis'));
