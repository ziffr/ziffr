-- Showcase visits (spec 0098, #2400): what erasing a person does with the visit tables (spec 0071). A link or a session belongs to
-- a made-up person (person_id) and records the Installation Admin who made the link (made_by); both are short-lived and only
-- ever used to sign in, so their rows go with the person.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('showcase_visit_links', 'person_id', 'erased', 'row'),
  ('showcase_visit_links', 'made_by', 'erased', 'row'),
  ('showcase_visit_sessions', 'person_id', 'erased', 'row'),
  ('showcase_visit_sessions', 'made_by', 'erased', 'row');
