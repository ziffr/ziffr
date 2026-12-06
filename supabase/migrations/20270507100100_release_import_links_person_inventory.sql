-- The person inventory (spec 0071): `last_reader` is a coarse label of the program that read an Import Link last
-- ('sheets', 'excel' or 'other'), never a person, so erasing a person has nothing to do with it.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('release_import_links', 'last_reader', 'not_a_person', null);
