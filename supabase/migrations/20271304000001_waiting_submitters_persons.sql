-- The person columns of waiting_submitters (20271304000000; GLOSSARY: Waiting Submitter) for erasing a person:
-- the row holds nothing but ids and goes with whoever it names or whoever added them.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('waiting_submitters', 'person_id', 'erased', 'row'),
  ('waiting_submitters', 'added_by', 'erased', 'row');
