-- Home's "Worth a look" (spec 0080, ticket #1674; GLOSSARY: Home, Alert, Target Range, Metric Owner): what a person
-- dismissed from the list on their own Home. A row is the person's own choice and is never read or changed for anyone
-- else. Its key names what was shown: a missed target by Metric and period ('t:<metric>:<period start>'), a fired Alert
-- by Alert and the moment it fired ('a:<alert>:<fired_at in ms>'), so a later miss or a new firing has another key and
-- shows again. Heads-ups keep their own table (heads_up_dismissed): they say "Not useful".
create table worth_a_look_dismissed (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  key text not null check (key ~ '^(t:[0-9]{1,15}:[0-9]{4}-[0-9]{2}-[0-9]{2}|a:[0-9]{1,15}:[0-9]{1,15})$'),
  metric_id bigint not null references metrics(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (workspace_id, person_id, key)
);
create index worth_a_look_dismissed_metric_idx on worth_a_look_dismissed (metric_id);
alter table worth_a_look_dismissed enable row level security;
revoke all on worth_a_look_dismissed from public, anon, authenticated;
select attach_demo_guard('worth_a_look_dismissed');

-- The demo is read-only for visitors (spec 0051): classify the new table as closed, as the allow-list asks of every table
-- with a workspace_id. Touches no demo rows.
insert into demo_closed_tables (table_name, reason) values
  ('worth_a_look_dismissed', 'Closed until a ticket of spec 0051 opens it: the demo is read-only for visitors.')
on conflict (table_name) do nothing;

-- The inventory of what holds a person (spec 0071): their dismissals go when they are erased.
insert into person_references (table_name, column_name, treatment, erasing) values
  ('worth_a_look_dismissed', 'person_id', 'erased', 'row');

-- A dismissal names a Metric of its own Workspace only.
create or replace function worth_a_look_same_workspace() returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from metrics where id = new.metric_id and workspace_id = new.workspace_id) then
    raise exception 'A dismissal must name a Metric of its own Workspace' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger worth_a_look_same_workspace before insert or update on worth_a_look_dismissed for each row execute function worth_a_look_same_workspace();

-- At most 1,000 dismissals a person in a Workspace, counted in the database under a lock so two calls at once cannot pass
-- it; one that is already there is not counted again.
create or replace function worth_a_look_cap() returns trigger language plpgsql set search_path = public as $$
declare n int;
begin
  perform pg_advisory_xact_lock(hashtext('worth_a_look:' || new.workspace_id::text || ':' || new.person_id));
  if exists (select 1 from worth_a_look_dismissed where workspace_id = new.workspace_id and person_id = new.person_id and key = new.key) then return new; end if;
  select count(*) into n from worth_a_look_dismissed where workspace_id = new.workspace_id and person_id = new.person_id;
  if n >= 1000 then raise exception 'worth_a_look_cap' using errcode = '23514'; end if;
  return new;
end $$;
create trigger worth_a_look_cap before insert on worth_a_look_dismissed for each row execute function worth_a_look_cap();

-- Leaving or being removed from a Workspace ends the person's dismissals there, as it ends their Alerts and Heads-up choices.
create or replace function end_worth_a_look() returns trigger language plpgsql security definer set search_path = public as $$
begin
  delete from worth_a_look_dismissed where workspace_id = old.workspace_id and person_id = old.user_id;
  return old;
end $$;
create trigger end_worth_a_look after delete on memberships for each row execute function end_worth_a_look();
