-- Answers from Microsoft Teams (spec 0076, ticket #1511; GLOSSARY: Delivery). Two limits are counted on the claims the
-- bot already keeps: how many card answers one Delivery has had, and how often one account was told to use the card.
-- The account is kept as a hash of its organisation's and its own Teams id. Rows still go after 31 days.
alter table teams_activities add column if not exists delivery_id bigint references deliveries(id) on delete set null;
alter table teams_activities add column if not exists account_key text check (account_key ~ '^[0-9a-f]{64}$');
create index if not exists teams_activities_delivery on teams_activities (delivery_id) where delivery_id is not null;
create index if not exists teams_activities_account on teams_activities (account_key, received_at) where account_key is not null;
