-- App Look (GLOSSARY: App Look; spec 0121, ticket 3): the Workspace's own look for Ziffr's screens, and which look a person
-- wears. Two columns with constant defaults, no row is touched, so the demo guard has nothing to refuse. The stored look is
-- data only (validated by the core on every write and again before it is drawn); the size check here is a second wall.
alter table workspaces add column app_look jsonb check (app_look is null or (jsonb_typeof(app_look) = 'object' and length(app_look::text) <= 12000));
alter table profiles add column app_look_choice text not null default 'workspace' check (app_look_choice in ('workspace', 'ziffr'));
