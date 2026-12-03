-- "No Action links for this person" (spec 0085, ticket #1845 part 2; GLOSSARY: Action link). After someone says "This wasn't
-- me" about a used link, no further link is made for them in that Workspace until they, or an Owner, allow links again.
-- A column on the membership, not a table: it is one fact about one person in one Workspace, it goes with the membership
-- (a removed person or a deleted Workspace takes it along), and no new table needs classifying for the demo or erasure.
alter table memberships add column action_links_off_at timestamptz;
