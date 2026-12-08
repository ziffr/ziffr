-- Moving an Approval to someone else (spec 0094, ticket #2271; GLOSSARY: Approval). An Approval task keeps, on its own
-- row, who has already approved this value in the same round (each step is a different person, and a moved Approval
-- is never given to one of them), and, when it took the place of a task that was moved: from whom, by whom (null: the
-- Approver was Away) and which task. Person ids and a task id only, never a value or a name. No foreign keys, as for
-- observation_history: the record outlives a person who leaves.
alter table actions
  add column earlier_approvers text[] not null default '{}',
  add column moved_from text,
  add column moved_by text,
  add column moved_from_action bigint;
