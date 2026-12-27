-- Spec 0134, ticket #3598: the Workspace setting "Assistants act after a yes". Off everywhere, in the Workspaces that
-- exist and in new ones: the launch migration decides the default once hold, notice and undo (ticket #3599) are there.
-- An Owner or Admin changes it; the Audit Log records it.
alter table public.workspaces add column assistants_act_after_yes boolean not null default false;

-- The permissions for acting after a yes are an assistant connection's only: the backstop for checkKeyRequest.
alter table public.access_keys add constraint access_keys_after_a_yes_assistant_only
  check (kind = 'assistant' or not (scopes && array['workspaces:create', 'people:invite', 'shares:confirm', 'figures:send', 'addresses:new']));
