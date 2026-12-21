-- A Practice Workspace for everyone (spec 0063; GLOSSARY: Practice Workspace): every person gets one made at their first
-- sign-in, once. This mark says it was tried, so a person who deleted theirs is not given a new one; they make one
-- again from their own settings. The unique index workspaces_one_practice_per_person already keeps one per person.
-- delete_practice_workspace (20270208100000) checks only that the Workspace was made for the person named, never an
-- Installation Admin, so it needs no change.
alter table profiles add column practice_offered_at timestamptz;
