-- Figures and a Task that wait for an invitation (spec 0134, section 4, ticket #3603). They are part of the invitation's Assistant
-- Proposal; this marks the one moment they were sent, refused or dropped, so that they leave at most once. Add-only.
alter table assistant_proposals add column followed_at timestamptz;
create index assistant_proposals_invited on assistant_proposals ((made ->> 'invitationId')) where kind = 'invitation' and followed_at is null;
