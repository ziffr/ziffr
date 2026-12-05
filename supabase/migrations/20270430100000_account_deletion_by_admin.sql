-- An Installation Admin's request to delete a person's account (spec 0084 ticket B11; GLOSSARY: Deleted person). It is the
-- same request row as the person's own, on the same seven days and the same job; this flag only says an Installation Admin
-- made it, so the emails say so and the audit line for Keep my account says so. The person's own confirmation sets it back
-- to false. Nothing here has a workspace_id, so the demo guard does not apply (the core refuses the demo person).
alter table account_deletions add column requested_by_admin boolean not null default false;
