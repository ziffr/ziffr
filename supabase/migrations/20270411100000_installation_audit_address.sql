-- The connecting network address of an operator action (spec 0084 ticket B7), where the caller records it. Add-only like
-- the rest of the audit; older lines and actions without a known address leave it empty.
alter table installation_audit_events add column if not exists network_address text check (network_address is null or char_length(network_address) <= 64);
create index on installation_audit_events (actor_id, id desc);
create index on installation_audit_events (subject, id desc);
