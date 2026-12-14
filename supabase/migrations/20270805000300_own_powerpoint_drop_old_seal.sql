-- Own PowerPoint (spec 0118, ticket 7): the sealing function of ticket 5 is no longer called; the key job uses the one
-- that also seals the Fill Spots (20270805000200). Dropped so that no second way to write the row stays behind.
drop function if exists seal_own_powerpoint(uuid, uuid, text, text, text, text);
