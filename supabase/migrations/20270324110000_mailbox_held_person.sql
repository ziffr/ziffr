-- The inventory of what holds a person (spec 0071): a held reply is its recipient's own reply waiting for their
-- confirmation, so it goes with them when they are erased. Touches no demo rows.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('mailbox_held', 'recipient_id', 'erased', 'row');
