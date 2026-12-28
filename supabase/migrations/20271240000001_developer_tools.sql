-- A person's own switch "Developer tools" (GLOSSARY: Developer tools): it only shows the Developer entry in their menu
-- and grants nothing. Off unless they switch it on.
alter table profiles add column if not exists developer_tools boolean not null default false;
