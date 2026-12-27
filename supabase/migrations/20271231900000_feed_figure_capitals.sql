-- A Feed figure may hold capital letters (spec 0130; GLOSSARY: Feed figure): the CRM templates name figures such as `closedWon`, and a template matches a
-- figure exactly, so the check that allowed small letters only refused a name the guides give. Adds only: the old check is replaced by a wider one, so every
-- row that held before holds still; no demo rows are touched.
alter table feed_metric_figures drop constraint if exists feed_metric_figures_figure_check;
alter table feed_metric_figures add constraint feed_metric_figures_figure_check check (figure ~ '^[a-zA-Z0-9:=._-]{1,80}$');
