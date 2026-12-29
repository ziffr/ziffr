-- When a Workspace last had an n8n address checked (GLOSSARY: Webhook; spec 0142), so that checks are spaced out: the
-- check makes the server call an address a person typed. Kept on the day's row of sends, whose slot the check takes.
alter table webhook_send_days add column checked_at timestamptz not null default '-infinity';
