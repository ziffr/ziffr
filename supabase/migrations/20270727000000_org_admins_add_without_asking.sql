-- "Organisation Admins may add people here without asking" (spec 0114, ticket 7): one switch per Workspace, off by default, changed
-- only by an Owner of the Workspace (the core checks). `org_auto_add_by` is the Owner who switched it on: the invitation function runs
-- as that Owner for an add that is approved at once. Not the demo's: the Organisation screens never exist for the demo.
alter table workspaces
  add column if not exists org_auto_add boolean not null default false,
  add column if not exists org_auto_add_by text;

-- Erasing a person (spec 0104): an opaque id; when that person is erased the switch is no longer usable (the core needs a current Owner).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('workspaces', 'org_auto_add_by', 'kept', null);
