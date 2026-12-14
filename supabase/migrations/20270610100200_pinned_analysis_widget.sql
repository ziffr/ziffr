-- The pinned analysis (spec 0100 ticket 7b; GLOSSARY: Pinned Analysis): a widget view that keeps only the recipe of an analysis result
-- (Method, Metric ids, settings) in `settings.analysis` and works the result out again on every read. The database only learns the new
-- view's name; no row is read or changed, so the demo guard has nothing to refuse.
alter table widgets drop constraint widgets_template_check;
alter table widgets add constraint widgets_template_check
  check (template in ('number','line','bars','gauge','table','forecast','correlation','matrix','drivers','scoreboard','progress','stacked','pareto','slope','running-total','bump','heatmap','ranked','share','pictogram','story-line','story','canvas','note','design','analysis'));
