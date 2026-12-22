-- A Practice Workspace is called "Nordwind Demo" (GLOSSARY: Practice Workspace): the name it was made with ("Practice
-- Workspace", and "Practice" in older rows) is replaced. Only a name that is still exactly one of those two is changed, so a
-- name its Owner chose stays. A Showcase Workspace is never touched. ziffr.demo_seed is on for this transaction only, as the
-- demo guard requires of a migration that updates demo rows (the Practice Workspace starts as a copy of the demo).
select set_config('ziffr.demo_seed', 'on', true);
update workspaces set name = 'Nordwind Demo'
  where practice_for is not null and showcase_id is null and name in ('Practice', 'Practice Workspace');
