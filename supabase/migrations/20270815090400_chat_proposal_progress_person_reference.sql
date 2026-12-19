-- Chat Proposals, ticket 3 (spec 0123): `chat_proposal_progress.owner` is a random token of one run of a proposal, made by the server and
-- never a person's id, so the inventory of what holds a person marks it as no person (as it does `api_idempotency.owner`). Add-only.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('chat_proposal_progress', 'owner', 'not_a_person', null);
