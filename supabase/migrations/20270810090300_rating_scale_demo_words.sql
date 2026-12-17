-- The Step labels of a Rating's Scale (spec 0122) are words a visitor of the demo may type, like a Metric's name: the demo's words guard knows the
-- column, so a seeded Metric keeps its Scale. Only this registry row is written: no demo row is touched (rule 5).
insert into demo_words_columns (table_name, column_name, kind) values ('metrics', 'scale', 'words') on conflict do nothing;
