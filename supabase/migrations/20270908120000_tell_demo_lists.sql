-- The demo is read-only and no visit writes these (no value counts there), so both are on the closed list.
insert into demo_closed_tables (table_name, reason) values
  ('tell_claims', 'written when a value counts, which no visit to the demo can cause'),
  ('tell_message_rows', 'rows of a Tell message waiting to be sent; the demo sends nothing')
on conflict (table_name) do nothing;
