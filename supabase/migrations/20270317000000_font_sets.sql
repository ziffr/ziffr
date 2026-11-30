-- Font Sets (spec 0078; GLOSSARY: Font Set): colours and fonts are picked separately. A dashboard or a deck may name a
-- Font Set of its own and a Workspace a team default, each by its key; null means none picked, so the next in the order
-- applies (own pick, team default, the Theme's fonts). The core accepts only the keys Ziffr lists and ignores a stored
-- one it no longer knows; the check here only bounds the text. The columns default to null, so no row changes.

alter table dashboards add column font_set text check (char_length(font_set) <= 40);
alter table decks add column font_set text check (char_length(font_set) <= 40);
alter table workspaces add column font_set text check (char_length(font_set) <= 40);

-- The demo: a seeded dashboard or deck keeps its fonts, as a seeded dashboard keeps its Theme. A Workspace's row is
-- closed to visitors altogether.
insert into demo_words_columns (table_name, column_name, kind) values ('dashboards', 'font_set', 'kept'), ('decks', 'font_set', 'kept') on conflict do nothing;
