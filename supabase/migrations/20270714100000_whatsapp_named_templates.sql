-- WhatsApp templates that name the Workspace (spec 0112, ticket 6b; GLOSSARY: Workspace, Prompt). A person with several
-- Workspaces behind one shared number must be told which Workspace is asking, so each of the three templates gets a second
-- version with the Workspace's name as a variable. They are kept in the same table under three new kinds. Only the list of
-- allowed kinds widens; no row is touched, so the demo guard has nothing to refuse. No personal data and no secret.
alter table whatsapp_templates drop constraint whatsapp_templates_kind_check;
alter table whatsapp_templates add constraint whatsapp_templates_kind_check
  check (kind in ('prompt', 'reminder', 'news', 'prompt_named', 'reminder_named', 'news_named'));
