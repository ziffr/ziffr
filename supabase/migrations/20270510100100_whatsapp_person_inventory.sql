-- The person inventory (spec 0071) learns two WhatsApp columns that only look like a person's: Meta's id of the Workspace's
-- own number (ticket 2), and the mark of the address a Contact's confirmation went to (a hash, ticket 3).
insert into person_references (table_name, column_name, treatment, erasing) values
  ('whatsapp_connections', 'phone_number_id', 'not_a_person', null),
  ('whatsapp_link_codes', 'address_mark', 'not_a_person', null);
