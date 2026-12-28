-- Feed Proposals (GLOSSARY: Feed Proposal, spec 0142) on the two lists every table is on: closed in the demo, and its
-- proposed_by column is a connection's or key's name, not a person.
insert into demo_closed_tables (table_name, reason) values
  ('feed_proposals', 'The demo has no Access Keys, so no assistant proposes a Feed there (spec 0142).')
on conflict (table_name) do nothing;
insert into person_references (table_name, column_name, treatment, erasing) values
  ('feed_proposals', 'proposed_by', 'not_a_person', null)
on conflict do nothing;
