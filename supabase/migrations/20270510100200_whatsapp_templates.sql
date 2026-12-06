-- The message templates of a Workspace's WhatsApp connection (spec 0075, ticket 4; GLOSSARY: Connector, Workspace). Ziffr
-- submits three English templates to Meta (a Prompt, a reminder, news) and keeps what Meta reports about each: its status
-- and category. Service role only: row level security stays on with no policies; who may do what is decided in the core
-- (whatsapp-templates.ts). The table holds no personal data and no secret (names and states of Ziffr's own templates), so
-- it is not sealed and has no entry in the inventory of what holds a person (spec 0071).
create table whatsapp_templates (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  kind text not null check (kind in ('prompt', 'reminder', 'news')),
  -- The template's name at Meta: lower case, digits and underscores.
  name text not null check (name ~ '^[a-z0-9_]{1,255}$'),
  language text not null default 'en' check (language ~ '^[a-z]{2}(_[A-Z]{2})?$'),
  -- As Meta reports them (UTILITY, MARKETING, AUTHENTICATION; PENDING, APPROVED, REJECTED, PAUSED, ...). 'NOT_SUBMITTED'
  -- and 'DELETED' are Ziffr's own: it could not submit the template, or Meta no longer lists it.
  category text not null default 'UTILITY' check (char_length(category) <= 40),
  status text not null default 'NOT_SUBMITTED' check (char_length(status) <= 40),
  meta_template_id text check (meta_template_id ~ '^[0-9]{1,30}$'),
  -- Plain words of what went wrong when submitting; never Meta's own text.
  note text check (char_length(note) <= 400),
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (workspace_id, kind)
);
alter table whatsapp_templates enable row level security;
revoke all on table whatsapp_templates from public, anon, authenticated;
select attach_demo_guard('public.whatsapp_templates');
insert into demo_closed_tables (table_name, reason) values
  ('whatsapp_templates', 'The demo connects no WhatsApp account, so it has no templates (spec 0075).')
on conflict (table_name) do nothing;

-- Whether an Owner or Admin allows templates Meta classes as marketing, which cost more; off until they say so.
alter table whatsapp_connections add column marketing_allowed boolean not null default false;
