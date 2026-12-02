-- The Mailbox poller, second security review (spec 0083, ticket 2; GLOSSARY: Mailbox, Held Reply). Add-only; touches no demo rows.
-- 'copy': a message whose Message-ID another sender's reply already used. It is never deleted by the poller; the row only
-- keeps it in view for a day, then it is left alone for good.
alter table mailbox_pending drop constraint mailbox_pending_kind_check;
alter table mailbox_pending add constraint mailbox_pending_kind_check check (kind in ('retry', 'limited', 'copy'));
-- mailbox_held has a workspace_id, so the demo's allow-list (spec 0051) wants it classified: closed, as the demo is read-only for visitors.
insert into demo_closed_tables (table_name, reason) values
  ('mailbox_held', 'Closed until a ticket of spec 0051 opens it: the demo is read-only for visitors.')
on conflict (table_name) do nothing;
