-- Chat writes (spec 0123, ticket 6; GLOSSARY: Chat writes): the Workspace's own switch for Ask Ziffr preparing Chat Proposals.
-- Its own column next to the Ask Ziffr switch (`enabled`), OFF by default even where reading is on, so no Workspace changes behaviour by upgrading.
alter table workspace_model_keys add column chat_writes boolean not null default false;
