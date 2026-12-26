-- Section (GLOSSARY: Section): its own words are words a person wrote, so the demo's words guard knows them, and it draws no Metric itself, as a Note Widget does not.
alter table widgets add constraint widgets_section_draws_no_metric check (template <> 'section' or cardinality(metric_ids) = 0);

-- One list with the core's (demo-words-columns.ts, DEMO_SETTING_WORD_KEYS). Only this table of rules is written: no demo row is read or changed.
update demo_words_columns set keys = array['kicker', 'headline', 'subline', 'footnote', 'source', 'note', 'sectionWords', 'highlight', 'callouts', 'panels', 'canvasSeed'] where table_name = 'widgets' and column_name = 'settings';
