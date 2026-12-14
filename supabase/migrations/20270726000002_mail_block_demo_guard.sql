-- Mail Blocks (ticket #2945; GLOSSARY: Mail Block): the two tables that name a Workspace are closed in the demo. The
-- demo mails nobody, so a visit writes neither.
insert into demo_closed_tables (table_name, reason) values
  ('mail_sent_marks', 'Notes mail handed to a mail server; the demo sends none.'),
  ('mail_block_sources', 'Says whose mail a provider reported; the demo sends none.');
select attach_demo_guard('mail_sent_marks');
select attach_demo_guard('mail_block_sources');
