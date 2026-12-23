-- Spec 0134, ticket #3598: the Workspace setting "Assistants act after a yes". Off in the Workspaces that exist (the first
-- default fills them), on in new ones (the second). An Owner or Admin changes it; the Audit Log records it.
alter table public.workspaces add column assistants_act_after_yes boolean not null default false;
alter table public.workspaces alter column assistants_act_after_yes set default true;
