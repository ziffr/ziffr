-- Telling the leads of a Hierarchy that everything below their item is in (spec 0131; GLOSSARY: Hierarchy Number).
-- A switch per number, off unless an Owner or Admin turns it on, and what was told, so each item is told once per period.
alter table hierarchy_numbers add column tell_leads boolean not null default false;

create table hierarchy_lead_tells (
  workspace_id uuid not null references workspaces (id) on delete cascade,
  number_id uuid not null references hierarchy_numbers (id) on delete cascade,
  item_id uuid not null references hierarchy_items (id) on delete cascade,
  period_start date not null,
  told_at timestamptz not null default now(),
  primary key (number_id, item_id, period_start)
);
alter table hierarchy_lead_tells enable row level security;
revoke all on table hierarchy_lead_tells from public, anon, authenticated;
select attach_demo_guard('hierarchy_lead_tells');

insert into demo_closed_tables (table_name, reason) values
  ('hierarchy_lead_tells', 'Hierarchies are not part of the demo.');
