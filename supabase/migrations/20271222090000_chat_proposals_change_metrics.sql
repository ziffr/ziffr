-- A Chat Proposal may also change many Metrics at once (GLOSSARY: Chat Proposal; spec 0138): one more kind.
alter table chat_proposals drop constraint chat_proposals_kind_check;
alter table chat_proposals add constraint chat_proposals_kind_check check (kind in ('record_values', 'undo_value', 'change_metrics'));
