-- One Feed per install (issue #2375; GLOSSARY: Pack, Feed): the Feed that "Create my Feed Key" made for this install.
-- A second press or a reload finds it and makes no further Feed or key. A Feed is deleted softly (feeds.deleted_at);
-- the core then treats the column as empty. Read and written only through the core (service role).
alter table pack_installs add column feed_id text references feeds(person_id) on delete set null;
