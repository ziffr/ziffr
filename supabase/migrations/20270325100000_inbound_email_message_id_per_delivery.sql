-- #1768: a Message-ID was unique across all Deliveries, so a stranger who saw someone's Message-ID (a cc) could send
-- mail with the same one from their own address and token, and the real reply was answered "duplicate" and lost.
-- Now it is unique per Delivery: one Delivery still refuses its own duplicate, another's Message-ID no longer matters.
-- Touches no demo rows.
drop index if exists inbound_emails_message_id_idx;
create unique index inbound_emails_delivery_message_id_idx on inbound_emails (delivery_id, message_id) where message_id is not null and delivery_id is not null;
