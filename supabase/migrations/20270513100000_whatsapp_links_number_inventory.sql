-- The person inventory (spec 0071) learns the column added in the last migration: Meta's id of the number a link was
-- made under is the Workspace's number, not anything of the person.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('whatsapp_links', 'phone_number_id', 'not_a_person', null)
  on conflict do nothing;
