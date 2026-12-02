-- Ties the mail server name a Receive a test email found to the mailbox it was found on (spec 0083, ticket 3; GLOSSARY: Mailbox).
-- mailbox_key is a SHA-256 hash (hex) of the mailbox's host and address; the name only counts while the mailbox in effect has the same key.
alter table installation_mail_tests add column mailbox_key text check (char_length(mailbox_key) <= 64);
