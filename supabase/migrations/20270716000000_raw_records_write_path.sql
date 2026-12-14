-- Raw Records, the write path (spec 0110, ticket 2; GLOSSARY: Raw Record, Period Figure, In-period Aggregation): every
-- value the core records is also written as a live Raw Record of its period, in the same transaction, and the core makes
-- the figure from the live Raw Records by the Metric's In-period Aggregation. Add-only. The figure is still the period's
-- observation, so no reader changes. The database never aggregates: values are sealed, the core computes and seals.
--
-- Down path (by hand): restore record_value_checked (20270617090000) and raw_records_follow_observation and reserve_row_ids
-- from the previous migrations, drop trigger metrics_follow_submission_rule and its function.
select set_config('ziffr.demo_seed', 'on', true);

-- 1. The core takes a Raw Record's id first, because a sealed number is bound to its row's id.
create or replace function reserve_row_ids(p_table text, p_count integer) returns bigint[] language plpgsql security definer set search_path = public as $$
declare
  seq text;
begin
  if p_table not in ('thread_messages', 'actions', 'deliveries', 'intake_log', 'audit_events', 'alerts', 'breakdown_rows', 'observations', 'prompts', 'raw_records') then
    raise exception 'Not a table with sealed columns: %', p_table;
  end if;
  if p_count is null or p_count < 1 or p_count > 1000 then
    raise exception 'Between 1 and 1000 ids at a time.';
  end if;
  seq := pg_get_serial_sequence(p_table, 'id');
  return array(select nextval(seq) from generate_series(1, p_count));
end;
$$;
revoke all on function reserve_row_ids(text, integer) from public, anon, authenticated;

-- 2. A Metric's In-period Aggregation follows its Submission Rule until the rule is retired (overwrite and keep both =
-- Last, add up = Sum, reject = First): a Metric made after the conversion, or whose rule is changed, gets the mapping at once.
create or replace function metrics_follow_submission_rule() returns trigger language plpgsql set search_path = public as $$
begin
  if (tg_op = 'INSERT' and new.in_period_aggregation = 'last')
     or (tg_op = 'UPDATE' and new.submission_rule is distinct from old.submission_rule and new.in_period_aggregation is not distinct from old.in_period_aggregation) then
    new.in_period_aggregation := case new.submission_rule when 'add' then 'sum' when 'reject' then 'first' else 'last' end;
  end if;
  return new;
end $$;
revoke all on function metrics_follow_submission_rule() from public, anon, authenticated;
drop trigger if exists metrics_follow_submission_rule on metrics;
create trigger metrics_follow_submission_rule before insert or update of submission_rule on metrics
  for each row execute function metrics_follow_submission_rule();

-- 3. Catch up with what the old code wrote since the conversion (review note on #2775): Metrics made since get their
-- mapping, a value overwritten or added to in place gets its converted Raw Record refreshed (the sealed text is bound to
-- the observation, so it is copied as it is), and a value written since gets its Raw Record. Run once, here, before any
-- Raw Record has a value of its own: the refresh must never run again once the core writes Raw Records.
select map_submission_rules(null);
update raw_records r set value = o.value, value_sealed = o.value_sealed
  from observations o
 where r.observation_id = o.id and (r.value is distinct from o.value or r.value_sealed is distinct from o.value_sealed);
select convert_to_raw_records(null);

-- 4. A deleted observation takes its Raw Records with it, and so do the Raw Records the core wrote for the period (they
-- belong to no observation) when it was the period's last value (Undo, purge, retention, a Metric's or Workspace's deletion).
create or replace function raw_records_follow_observation() returns trigger
language plpgsql security definer set search_path = public as $$
declare was text := current_setting('ziffr.demo_seed', true);
begin
  perform set_config('ziffr.demo_seed', 'on', true);
  delete from raw_records where observation_id = old.id;
  if not exists (select 1 from observations o where o.metric_id = old.metric_id and o.period_start = old.period_start) then
    delete from raw_records where metric_id = old.metric_id and period_start = old.period_start;
  end if;
  perform set_config('ziffr.demo_seed', coalesce(was, ''), true);
  return old;
end $$;

-- 5. The write step: record_value_checked, then in the same transaction the Raw Records. p_raw (null: none, as before) is
-- {id, value, value_sealed, expect_live, expect_max, supersede, baseline: {id, value, value_sealed}}: the new Raw Record,
-- how many live ones the core read and the newest id among them (the write is refused with ZF409 when the period's live
-- Raw Records are not exactly those, under the period's lock that record_value takes), whether the live ones are
-- superseded first, and the one that stands in for them. The lock order is the one record_value has: the period's
-- advisory lock, then the latest observation's row, then (here) the period's Raw Records.
drop function if exists public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean);
create function public.record_value_checked(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text default null, p_hold jsonb default null, p_fits boolean default false, p_raw jsonb default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_rej boolean; v_ws uuid; v_live int; v_max bigint; v_was text;
begin
  v_id := public.record_value(p_metric, p_period, p_op, p_new_id, p_value, p_value_sealed, p_submitter, p_source, p_access_key, p_imported, p_expect_id, p_expect_count, p_expect_value, p_expect_rows, p_rows, p_entered_by);
  if p_raw is not null then
    select workspace_id into v_ws from metrics where id = p_metric;
    select count(*), coalesce(max(r.id), 0) into v_live, v_max from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live';
    if v_live is distinct from (p_raw->>'expect_live')::int or v_max is distinct from (p_raw->>'expect_max')::bigint then
      raise exception 'The period''s raw records changed meanwhile.' using errcode = 'ZF409';
    end if;
    -- The table is closed in the demo (visitors change figures through observations): the flag is raised for these statements and put back.
    v_was := current_setting('ziffr.demo_seed', true);
    perform set_config('ziffr.demo_seed', 'on', true);
    if coalesce((p_raw->>'supersede')::boolean, false) then
      update raw_records set state = 'superseded' where metric_id = p_metric and period_start = p_period and state = 'live';
    end if;
    if p_raw->'baseline' is not null and jsonb_typeof(p_raw->'baseline') = 'object' then
      insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source)
        overriding system value
        values ((p_raw->'baseline'->>'id')::bigint, v_ws, p_metric, p_period, (p_raw->'baseline'->>'value')::numeric, p_raw->'baseline'->>'value_sealed', 'live', p_source);
    end if;
    insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source)
      overriding system value
      values ((p_raw->>'id')::bigint, v_ws, p_metric, p_period, (p_raw->>'value')::numeric, p_raw->>'value_sealed', 'live', p_source);
    perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  end if;
  select rejected into v_rej from period_states where metric_id = p_metric and period_start = p_period;
  update period_states set rejected = false where metric_id = p_metric and period_start = p_period and rejected;
  if p_hold is not null then
    insert into period_states as s (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, updated_at)
      values (p_metric, p_period, 'approval', false, false, 0, null, p_hold->>'approval_for', p_hold->>'note', true, now())
      on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
        approval_for = excluded.approval_for, note = excluded.note, held_for_range = true, updated_at = now();
  elsif p_fits then
    update period_states set state = 'published', approval_step = null, approval_action_id = null, approval_for = null, note = null, updated_at = now()
      where metric_id = p_metric and period_start = p_period and ((state = 'approval' and held_for_range) or (state = 'submitted' and coalesce(v_rej, false) and not so_far));
  end if;
  return v_id;
end $$;
revoke execute on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) to service_role;

select set_config('ziffr.demo_seed', 'off', true);
