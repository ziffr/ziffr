-- Release Lists: deleting a profile must never delete a list (spec 0081, owner decision 2026-12-03). The first migration made
-- the owner foreign key `on delete cascade`, so any path that deletes a profile (a lone person, an unused Workspace's cleanup)
-- still took the lists and their Releases with it. Now the owner is emptied, and the BEFORE UPDATE trigger marks the list ended.
-- (A Workspace that is deleted still takes its lists, by the workspace foreign key.)
alter table release_lists drop constraint release_lists_owner_id_fkey;
alter table release_lists add constraint release_lists_owner_id_fkey foreign key (owner_id) references profiles(id) on delete set null;
-- A list without an Owner is always an ended one. Existing rows have an Owner, and the core inserts the actor's person id.
alter table release_lists add constraint release_lists_ownerless_is_ended check (owner_id is not null or ended_at is not null);
