-- Quick add (spec 0077, ticket #1545; GLOSSARY: Quick add): whether a Workspace lets its people send a value without
-- being asked, by chat, email and the home page. On by default; an Owner or Admin switches it off. The API and
-- assistants are not governed by it.
alter table public.workspaces add column quick_add boolean not null default true;
