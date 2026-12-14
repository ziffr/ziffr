-- The one-time mails of the move to billing at the Organisation (spec 0114a section 3, ticket #3032) are sent once per Organisation:
-- this records that the pass for it has run, so a Workspace added months later never makes the Organisation look like one with
-- several holders. Same table, same closed rules as organisation_billing_told (service role only, closed to the demo).
alter table organisation_billing_told add column migration_done_at timestamptz;
