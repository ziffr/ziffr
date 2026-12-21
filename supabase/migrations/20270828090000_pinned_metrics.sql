-- Pinned Metrics (GLOSSARY: Pinned Metric, Home): the numbers a person keeps on Home, in the order they pinned them, per
-- person and Workspace. A row only says "this person pinned this Metric here"; whether they may still see it is decided
-- when it is read (the core drops a Metric they may no longer see), so nothing here grants sight. Service role only: row
-- level security stays on with no policies.
create table pinned_metrics (
  workspace_id uuid not null references workspaces(id) on delete cascade,
  person_id text not null references profiles(id) on delete cascade,
  metric_id bigint not null references metrics(id) on delete cascade,
  -- The place in the person's list, counting from 0.
  position int not null check (position >= 0),
  created_at timestamptz not null default now(),
  primary key (workspace_id, person_id, metric_id)
);
create index pinned_metrics_person_idx on pinned_metrics (workspace_id, person_id, position);
create index pinned_metrics_metric_idx on pinned_metrics (metric_id);
alter table pinned_metrics enable row level security;
select attach_demo_guard('pinned_metrics');
insert into demo_closed_tables (table_name, reason) values
  ('pinned_metrics', 'A person''s own pins on Home; the demo''s people are shared by every visitor.');

-- At most 6 per person and Workspace, also when two are pinned at once (the core checks first, with words of its own).
create or replace function pinned_metrics_max() returns trigger
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('pinned_metrics:' || new.workspace_id::text || ':' || new.person_id));
  if (select count(*) from pinned_metrics p where p.workspace_id = new.workspace_id and p.person_id = new.person_id) >= 6 then
    raise exception using errcode = 'ZF542', message = 'At most 6 Metrics can be pinned';
  end if;
  return new;
end;
$$;
create trigger pinned_metrics_max before insert on pinned_metrics
  for each row execute function pinned_metrics_max();

-- A person's pins are theirs alone and go with them (personal data, erasure).
insert into person_references (table_name, column_name, treatment, erasing) values ('pinned_metrics', 'person_id', 'erased', 'row');
