-- A deck a key or an assistant made or changed (ticket #3809; GLOSSARY: Deck, Deck Mail, Access Key). While it is set, no
-- key prepares or sends a mail of the deck: the person presses Send, or saves the deck in Ziffr, which takes it off.
-- "decks" has row level security on already, and the demo guard watches the whole table.
alter table decks add column written_by_key boolean not null default false;
