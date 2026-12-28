-- Marks the Starter Kit installs that testing made (GLOSSARY: Developer tools), so that testing again and "Remove the
-- test copy" never touch a kit the person set up themselves. Installs made before this stay unmarked.
alter table pack_installs add column if not exists test_copy boolean not null default false;
