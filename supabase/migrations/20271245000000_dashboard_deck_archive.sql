-- Archived Dashboards and Decks (spec 0084 part C): hidden from lists, brought back at any time. Who did it is in the Audit Log,
-- so no person is kept here and account deletion has nothing to clear.
alter table dashboards add column archived_at timestamptz;
alter table decks add column archived_at timestamptz;
