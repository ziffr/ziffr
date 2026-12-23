-- Which figure of an upper item the level above adds up, per Hierarchy Number and from a period on (spec 0131; ticket
-- #3505). No row means what is below. With "own figure where given", an item's own figure counts instead of its sum.
create table hierarchy_rollups (
  workspace_id uuid not null references workspaces (id) on delete cascade,
  number_id uuid not null references hierarchy_numbers (id) on delete cascade,
  -- The first day of the first period it applies to.
  from_period date not null,
  own_counts boolean not null,
  created_by text references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (number_id, from_period)
);
create index hierarchy_rollups_workspace on hierarchy_rollups (workspace_id);

-- A changed setting makes every sum from that period on a different one: stale at once, never written by a run that read
-- the old setting (the tree's version moves), and worked out again. `moved` keeps figures hidden meanwhile; `parts` lets
-- a sum of condensed values go, which cannot be added up again under the new setting.
create function mark_sum_rollup() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r hierarchy_rollups;
begin
  if tg_op = 'DELETE' then r := old; else r := new; end if;
  -- A cascade that removes a Workspace marks nothing.
  if not exists (select 1 from workspaces w where w.id = r.workspace_id) then return null; end if;
  update hierarchies h set tree_version = nextval('hierarchy_sum_stamp') from hierarchy_numbers n
  where n.id = r.number_id and h.id = n.hierarchy_id and n.rule = 'added_up' and n.removed_at is null;
  if not found then return null; end if;
  update hierarchy_sums set stale = true where number_id = r.number_id and period_start >= r.from_period;
  insert into hierarchy_sum_marks (workspace_id, number_id, item_id, period_start, moved, parts)
  select r.workspace_id, r.number_id, x.item_id, x.period_start, true, true from (
    select s.item_id, s.period_start from hierarchy_sums s where s.number_id = r.number_id and s.period_start >= r.from_period
    union
    select m.hierarchy_item_id, o.period_start from metrics m join observations o on o.metric_id = m.id
    where m.hierarchy_number_id = r.number_id and o.period_start >= r.from_period
  ) x
  on conflict (number_id, item_id, period_start) do update set moved = true, parts = true, stamp = nextval('hierarchy_sum_stamp');
  return null;
end;
$$;
-- Only a change of the setting counts: erasing a person empties `created_by`, which must not touch any sum.
create trigger hierarchy_rollups_sum after insert or delete or update of number_id, from_period, own_counts on hierarchy_rollups
  for each row execute function mark_sum_rollup();

alter table hierarchy_rollups enable row level security;
revoke all on table hierarchy_rollups from public, anon, authenticated;
select attach_demo_guard('hierarchy_rollups');

insert into person_references (table_name, column_name, treatment, erasing) values
  ('hierarchy_rollups', 'created_by', 'erased', 'value');

insert into demo_closed_tables (table_name, reason) values
  ('hierarchy_rollups', 'Hierarchies are not part of the demo.')
on conflict (table_name) do nothing;

-- Changes the setting from a period on and writes its Audit Log line in ONE transaction, under a lock on the number's row,
-- so saves at once cannot interleave and no change goes unlogged. The core checks who may and prepares the sealed line.
-- True when something changed; false (and nothing written) when it already is so from that period on.
create function set_hierarchy_rollup(p_workspace uuid, p_number uuid, p_from date, p_counts boolean, p_person text, p_event jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_needed boolean; v_later int; v_same boolean;
begin
  perform 1 from hierarchy_numbers where id = p_number and workspace_id = p_workspace and rule = 'added_up' and removed_at is null for update;
  if not found then raise exception 'No added-up number of this Workspace'; end if;
  if p_event is null or p_event->>'kind' is distinct from 'hierarchy.rollup_changed' or (p_event->>'workspace_id')::uuid is distinct from p_workspace
     or p_event->>'actor_id' is distinct from p_person then
    raise exception 'Not the event of this change';
  end if;
  -- The new change takes the place of those from this period on; none is stored where what came before already says it.
  v_needed := p_counts is distinct from coalesce((select own_counts from hierarchy_rollups where number_id = p_number and from_period < p_from order by from_period desc limit 1), false);
  select count(*), coalesce(bool_and(from_period = p_from and own_counts = p_counts), false) into v_later, v_same
    from hierarchy_rollups where number_id = p_number and from_period >= p_from;
  if (v_needed and v_later = 1 and v_same) or (not v_needed and v_later = 0) then return false; end if;
  delete from hierarchy_rollups where number_id = p_number and from_period >= p_from;
  if v_needed then
    insert into hierarchy_rollups (workspace_id, number_id, from_period, own_counts, created_by) values (p_workspace, p_number, p_from, p_counts, p_person);
  end if;
  insert into audit_events (id, workspace_id, actor_id, actor_name, access_key_id, kind, object_type, object_id, object_name, details)
  overriding system value
  values ((p_event->>'id')::bigint, p_workspace, p_person, p_event->>'actor_name', (p_event->>'access_key_id')::bigint, 'hierarchy.rollup_changed',
          p_event->>'object_type', p_event->>'object_id', p_event->>'object_name', p_event->'details');
  return true;
end $$;
revoke execute on function set_hierarchy_rollup(uuid, uuid, date, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function set_hierarchy_rollup(uuid, uuid, date, boolean, text, jsonb) to service_role;
