-- The Mailbox poller, third security review (spec 0083, ticket 2; GLOSSARY: Mailbox). Add-only; touches no demo rows.
-- sender_hash: a hash of the sender's address on a 'limited' row, so one sender cannot take more than a few places in the
-- retry room (an address is never stored). note: a plain-words line from the last run for Installation Health, such as
-- replies left in the mailbox because too many are waiting; it holds no address and no message text.
alter table mailbox_pending add column sender_hash text check (char_length(sender_hash) <= 64);
create index mailbox_pending_sender_idx on mailbox_pending (sender_hash) where sender_hash is not null;
alter table mailbox_health add column note text check (char_length(note) <= 300);
