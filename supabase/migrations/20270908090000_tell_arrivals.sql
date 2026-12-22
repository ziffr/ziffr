-- Tell when a value arrives, and when all values are in (issue #3510; GLOSSARY: Tell): what has already been told (once per
-- period, kept by unique indexes), which numbers a waiting message is about, and silent seeding so that a value that
-- counted before a step existed is never told later. Nothing here holds a value.

-- One row per thing told (or silently passed, as after an Import): per Metric and period for "a value arrives"
-- (metric_id set), per length of period and period for "all values are in" (metric_id null).
create table tell_claims (
  workflow_id bigint not null references workflows(id) on delete cascade,
  step_id text not null,
  metric_id bigint references metrics(id) on delete cascade,
  span text not null default '',
  period_start date not null,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index tell_claims_metric_once on tell_claims (workflow_id, step_id, metric_id, period_start) where metric_id is not null;
create unique index tell_claims_all_once on tell_claims (workflow_id, step_id, span, period_start) where metric_id is null;
create index tell_claims_metric_idx on tell_claims (metric_id);
alter table tell_claims enable row level security;
select attach_demo_guard('tell_claims');

-- 'arrives' or 'all_in' for a message of one of the two conditions: its words are written again as it leaves, from what
-- its recipient may see then. tell_composed_at closes it: nothing is added after that.
alter table deliveries add column tell_arrivals text check (tell_arrivals in ('arrives', 'all_in'));
alter table deliveries add column tell_composed_at timestamptz;
-- One open "a value arrives" message per person, so that values arriving at once still go out as one.
create unique index deliveries_tell_open on deliveries (workspace_id, recipient_id)
  where tell_arrivals = 'arrives' and mail_state = 'queued' and attempts = 0 and tell_composed_at is null;

-- The numbers one such message is about.
create table tell_message_rows (
  delivery_id bigint not null references deliveries(id) on delete cascade,
  workflow_id bigint not null references workflows(id) on delete cascade,
  metric_id bigint not null references metrics(id) on delete cascade,
  period_start date not null,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  primary key (delivery_id, metric_id, period_start)
);
create index tell_message_rows_metric_idx on tell_message_rows (metric_id);
alter table tell_message_rows enable row level security;
select attach_demo_guard('tell_message_rows');

-- Adds a number to a message still waiting; false once it is composed, tried or gone. The row lock makes it wait for,
-- or be seen by, the sender that closes the message.
create or replace function attach_tell_row(p_ws uuid, p_delivery bigint, p_workflow bigint, p_metric bigint, p_period date) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from deliveries where id = p_delivery and workspace_id = p_ws and tell_arrivals = 'arrives'
    and mail_state = 'queued' and attempts = 0 and tell_composed_at is null for update;
  if not found then return false; end if;
  insert into tell_message_rows (delivery_id, workflow_id, metric_id, period_start, workspace_id)
  values (p_delivery, p_workflow, p_metric, p_period, p_ws) on conflict do nothing;
  return true;
end $$;
revoke execute on function attach_tell_row(uuid, bigint, bigint, bigint, date) from public, anon, authenticated;
grant execute on function attach_tell_row(uuid, bigint, bigint, bigint, date) to service_role;

-- Claims, without telling anyone, every period that already counted for the arrival steps of a Workflow. p_step null: all.
create or replace function seed_tell_claims(p_workflow bigint, p_step text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  for s in
    select w.workspace_id as ws, st->>'id' as id, st->'condition'->>'kind' as kind
    from workflows w, jsonb_array_elements(case when jsonb_typeof(w.config->'steps') = 'array' then w.config->'steps' else '[]'::jsonb end) st
    where w.id = p_workflow and st->>'type' = 'tell' and st->'condition'->>'kind' in ('value_arrives', 'all_values_in')
      and st->>'id' is not null and (p_step is null or st->>'id' = p_step)
  loop
    if s.kind = 'value_arrives' then
      insert into tell_claims (workflow_id, step_id, metric_id, period_start, workspace_id)
      select distinct p_workflow, s.id, m.id, o.period_start, s.ws
      from metrics m join observations o on o.metric_id = m.id
      where m.workflow_id = p_workflow and m.workspace_id = s.ws
        and not exists (select 1 from period_states p where p.metric_id = m.id and p.period_start = o.period_start
          and (p.state in ('asked', 'approval') or p.rejected or (p.state = 'submitted' and not p.so_far)))
      on conflict do nothing;
    else
      -- A period is in when no Metric that was there by its end still lacks a counted value.
      insert into tell_claims (workflow_id, step_id, span, period_start, workspace_id)
      select p_workflow, s.id, seen.span, seen.period_start, s.ws
      from (select distinct m.period::text as span, o.period_start from metrics m join observations o on o.metric_id = m.id
            where m.workflow_id = p_workflow and m.workspace_id = s.ws) seen
      where not exists (
        select 1 from metrics m where m.workflow_id = p_workflow and m.workspace_id = s.ws and m.period::text = seen.span
          and m.archived_at is null and m.formula is null
          and m.created_at < seen.period_start + (case seen.span when 'day' then interval '1 day' when 'week' then interval '7 days'
            when 'month' then interval '1 month' when 'quarter' then interval '3 months' else interval '1 year' end)
          and (not exists (select 1 from observations o where o.metric_id = m.id and o.period_start = seen.period_start)
            or exists (select 1 from period_states p where p.metric_id = m.id and p.period_start = seen.period_start
              and (p.state in ('asked', 'approval', 'submitted') or p.rejected))))
      on conflict do nothing;
    end if;
  end loop;
end $$;
revoke execute on function seed_tell_claims(bigint, text) from public, anon, authenticated;
grant execute on function seed_tell_claims(bigint, text) to service_role;

create or replace function seed_tell_claims_on_workflow() returns trigger
language plpgsql security definer set search_path = public as $$
declare st jsonb;
begin
  for st in select * from jsonb_array_elements(case when jsonb_typeof(new.config->'steps') = 'array' then new.config->'steps' else '[]'::jsonb end) loop
    if st->>'type' = 'tell' and st->'condition'->>'kind' in ('value_arrives', 'all_values_in')
      and (tg_op = 'INSERT' or not exists (
        select 1 from jsonb_array_elements(case when jsonb_typeof(old.config->'steps') = 'array' then old.config->'steps' else '[]'::jsonb end) o
        where o->>'id' = st->>'id' and o->'condition'->>'kind' = st->'condition'->>'kind'))
    then
      perform seed_tell_claims(new.id, st->>'id');
    end if;
  end loop;
  return null;
end $$;
create trigger workflows_seed_tell_claims after insert or update of config on workflows
  for each row execute function seed_tell_claims_on_workflow();

create or replace function seed_tell_claims_on_metric() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.workflow_id is distinct from old.workflow_id or new.archived_at is distinct from old.archived_at then
    if new.workflow_id is not null then perform seed_tell_claims(new.workflow_id); end if;
    if old.workflow_id is not null and old.workflow_id is distinct from new.workflow_id then perform seed_tell_claims(old.workflow_id); end if;
  end if;
  return null;
end $$;
create trigger metrics_seed_tell_claims after update of workflow_id, archived_at on metrics
  for each row execute function seed_tell_claims_on_metric();
