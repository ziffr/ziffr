-- The allowance on Raw Records (spec 0110, ticket 11; GLOSSARY: Raw Record allowance): a safeguard against a runaway Feed, never a product limit
-- (price stays per Metric). A Workspace may hold this many live Raw Records: its own number if one was set (Installation Admin), else 100000, or
-- 2000 for each Metric of its plan's Workspace Limit when that is more. A write that would take it over is refused whole (ZF456), nothing is deleted,
-- and raising the number or the plan lifts it. The check is a count that stops at the allowance (partial index; it reads one entry per live row, so it costs as much as the Workspace holds); within a tenth of the allowance (at most
-- 1000 rows) of it, writes take the Workspace's advisory lock after the period's and count again, so the last rows are exact. Further out, a burst of
-- writes that read the count at the same moment may together pass the margin by at most the rows they add (up to ten each). Add-only; it touches
-- no Raw Record and no figure. Down path (by hand): restore record_value_checked from 20270718000000, drop raw_allowance_of, claim_raw_allowance_notice,
-- the index and the two columns.
select set_config('ziffr.demo_seed', 'on', true);

alter table workspaces add column if not exists raw_allowance int check (raw_allowance is null or raw_allowance between 10 and 100000000);
-- The allowance the Owners were last told they had reached: each number is told once.
alter table workspaces add column if not exists raw_allowance_told int;
create index if not exists raw_records_live_workspace on raw_records (workspace_id) where state = 'live';

create or replace function public.raw_allowance_of(p_ws uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select w.raw_allowance from workspaces w where w.id = p_ws),
    greatest(100000, coalesce((select l.metrics from workspace_limit_of(p_ws) l limit 1), 0)::bigint * 2000)::int
  )
$$;
revoke all on function public.raw_allowance_of(uuid) from public, anon, authenticated;
grant execute on function public.raw_allowance_of(uuid) to service_role;

-- Claims the notice for one allowance: true for the one call that may send it, false for every other (and for a number told before).
create or replace function public.claim_raw_allowance_notice(p_ws uuid, p_allowance int) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  update workspaces set raw_allowance_told = p_allowance where id = p_ws and raw_allowance_told is distinct from p_allowance returning id into v_id;
  return v_id is not null;
end $$;
revoke all on function public.claim_raw_allowance_notice(uuid, int) from public, anon, authenticated;
grant execute on function public.claim_raw_allowance_notice(uuid, int) to service_role;

create or replace function public.record_value_checked(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text default null, p_hold jsonb default null, p_fits boolean default false, p_raw jsonb default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_rej boolean; v_ws uuid; v_live int; v_max bigint; v_was text; v_rec bigint; v_allow int; v_grow int; v_held int;
begin
  select coalesce(max(id), 0) into v_rec from value_recordings where metric_id = p_metric and period_start = p_period;
  v_id := public.record_value(p_metric, p_period, p_op, p_new_id, p_value, p_value_sealed, p_submitter, p_source, p_access_key, p_imported, p_expect_id, p_expect_count, p_expect_value, p_expect_rows, p_rows, p_entered_by);
  if p_raw is not null then
    select workspace_id into v_ws from metrics where id = p_metric;
    select count(*), coalesce(max(r.id), 0) into v_live, v_max from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live';
    if v_live is distinct from (p_raw->>'expect_live')::int or v_max is distinct from (p_raw->>'expect_max')::bigint then
      raise exception 'The period''s raw records changed meanwhile.' using errcode = 'ZF409';
    end if;
    -- The allowance (spec 0110, ticket 11): a write that would leave the Workspace holding more live Raw Records than it may is refused, whole.
    -- Only a write that grows the Workspace is asked (what it adds less what it removes: the period it replaces, the values it folds).
    v_allow := public.raw_allowance_of(v_ws);
    v_grow := 1 + (case when jsonb_typeof(p_raw->'baseline') = 'object' then 1 else 0 end) + coalesce(jsonb_array_length(p_raw->'fold'->'parts'), 0)
      - coalesce(jsonb_array_length(p_raw->'fold'->'delete_ids'), 0) - (case when coalesce((p_raw->>'supersede')::boolean, false) then v_live else 0 end);
    if v_grow > 0 then
      -- The count stops at the allowance (partial index raw_records_live_workspace) but reads one index entry per live row of the Workspace (about 90,000 near the default),
      -- while the period's lock is held: not cheap, kept for being exact (follow-up: a per-Workspace counter). Far from the allowance nothing is locked; within the margin the
      -- Workspace's lock is taken (after the period's, as in the lock order) and the count is made again, so the last rows are never over-spent.
      select count(*) into v_held from (select 1 from raw_records where workspace_id = v_ws and state = 'live' limit v_allow + 1) x;
      if v_held + v_grow > v_allow - least(1000, v_allow / 10) then
        perform pg_advisory_xact_lock(hashtext('raw_allowance'), hashtext(v_ws::text));
        select count(*) into v_held from (select 1 from raw_records where workspace_id = v_ws and state = 'live' limit v_allow + 1) x;
        if v_held + v_grow > v_allow then
          raise exception 'The Workspace has reached its allowance of Raw Records.' using errcode = 'ZF456';
        end if;
      end if;
    end if;
    -- The table is closed in the demo (visitors change figures through observations): the flag is raised for these statements and put back.
    v_was := current_setting('ziffr.demo_seed', true);
    perform set_config('ziffr.demo_seed', 'on', true);
    if coalesce((p_raw->>'supersede')::boolean, false) then
      update raw_records set state = 'superseded', left_at_write = (p_raw->>'id')::bigint where metric_id = p_metric and period_start = p_period and state = 'live';
    end if;
    if p_raw->'baseline' is not null and jsonb_typeof(p_raw->'baseline') = 'object' then
      insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source, write_id)
        overriding system value
        values ((p_raw->'baseline'->>'id')::bigint, v_ws, p_metric, p_period, (p_raw->'baseline'->>'value')::numeric, p_raw->'baseline'->>'value_sealed', 'live', p_source, (p_raw->>'id')::bigint);
    end if;
    insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source, write_id)
      overriding system value
      values ((p_raw->>'id')::bigint, v_ws, p_metric, p_period, (p_raw->>'value')::numeric, p_raw->>'value_sealed', 'live', p_source, (p_raw->>'id')::bigint);
    -- Rolling fold (spec 0110, ticket 4): the oldest values and the old summary become the new summary, in this same write.
    if p_raw->'fold' is not null and jsonb_typeof(p_raw->'fold') = 'object' then
      perform public.apply_fold(v_ws, p_metric, p_period, p_raw->'fold', (p_raw->>'id')::bigint, p_source);
    end if;
    perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
    -- The recording this write made (if it made one) knows its Raw Records, so Undo can take them back.
    update value_recordings set raw_write_id = (p_raw->>'id')::bigint where id = (select max(x.id) from value_recordings x where x.metric_id = p_metric and x.period_start = p_period) and id > v_rec;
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
