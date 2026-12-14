-- The bullet chart (ticket 3079, view "Against the Target"): a widget view the database must know by name, or a widget placed with
-- it is refused by the template check. No row is read or changed, so the demo guard has nothing to refuse.
alter table widgets drop constraint widgets_template_check;
alter table widgets add constraint widgets_template_check
  check (template in ('number','line','bars','gauge','table','forecast','correlation','matrix','drivers','scoreboard','progress','bullet','stacked','pareto','slope','running-total','bump','heatmap','ranked','share','pictogram','story-line','story','canvas','note','design','analysis'));
