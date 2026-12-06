-- Receiving WhatsApp replies (spec 0075, ticket #2114; GLOSSARY: Prompt, Delivery, Reply). "Stop these" on a Prompt or
-- reminder stops them on WhatsApp for that person in that Workspace (as telegram_opt_outs does for Telegram); the
-- Delivery a reply quoted is kept with the message that claimed it, to count the replies a Delivery takes; and the
-- last time a hint was sent to a number is kept, so a stranger's message cannot be answered over and over.
create table whatsapp_opt_outs (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  opted_out_at timestamptz not null default now(),
  primary key (workspace_id, person_id)
);
alter table whatsapp_opt_outs enable row level security;
revoke all on table whatsapp_opt_outs from public, anon, authenticated;

alter table whatsapp_messages add column delivery_id bigint references deliveries(id) on delete set null;
alter table whatsapp_messages add column outcome text check (outcome is null or char_length(outcome) <= 40);
create index whatsapp_messages_delivery on whatsapp_messages (delivery_id) where delivery_id is not null;

alter table whatsapp_links add column last_hint_at timestamptz;

select attach_demo_guard('public.whatsapp_opt_outs');
insert into demo_closed_tables (table_name, reason) values
  ('whatsapp_opt_outs', 'The demo connects no WhatsApp account; nobody can stop it (spec 0075).')
  on conflict (table_name) do nothing;
create trigger practice_refuses before insert or update on whatsapp_opt_outs for each row execute function practice_refuses();

insert into person_references (table_name, column_name, treatment, erasing) values
  ('whatsapp_opt_outs', 'person_id', 'erased', 'row')
  on conflict do nothing;

-- A value or a reply that came by WhatsApp says so: the Source of an answer, the way a Prompt was answered and where a
-- change that goes to a Webhook came from.
alter table deliveries drop constraint if exists deliveries_answer_source_check;
alter table deliveries add constraint deliveries_answer_source_check check (answer_source in ('slack','mail','telegram','teams','web_form','whatsapp'));
alter table prompts drop constraint if exists prompts_answered_source_check;
alter table prompts add constraint prompts_answered_source_check check (answered_source in ('slack','mail','telegram','teams','web_form','api','whatsapp'));
alter table webhook_sends drop constraint if exists webhook_sends_source_type_check;
alter table webhook_sends add constraint webhook_sends_source_type_check
  check (source_type in ('app', 'api', 'mcp', 'email', 'slack', 'telegram', 'teams', 'whatsapp', 'web_form', 'ticket_system', 'workflow', 'system', 'webhook'));
