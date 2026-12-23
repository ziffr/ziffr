-- Stage (spec 0136, ticket #3657): the label a Workspace may carry, Build, Test or Live; none by default. It orders
-- Workspaces on screen and sets defaults, and forbids nothing. Written by the core only, for an Owner.
alter table workspaces add column stage text check (stage in ('build', 'test', 'live'));
