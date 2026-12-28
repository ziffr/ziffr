-- Developer, Test installs nothing any more, so the mark on installs that testing made goes (GLOSSARY: Developer tools).
-- Never released: no Installation holds a marked install it has to keep apart.
alter table pack_installs drop column if exists test_copy;
