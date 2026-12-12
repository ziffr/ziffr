-- Raw Records, ticket 4 of spec 0110 (GLOSSARY: Raw Record, Period Figure, In-period Aggregation, Undo, Correction): the rolling fold and
-- the roll-up. A period keeps the newest K live values (default 300); the write that crosses K folds the older ones, with the old summary,
-- into one summary of the period, in the same transaction. The summary is a few live Raw Records with `summary_part` set (first, last,
-- min, max, count, sum, exact_hi, exact_lo), each sealed like any Raw Record, so no figure changes: the core makes the figure from
-- the summary and the values. At the Lock every Raw Record of the period goes (the figure stays); a period that is never locked
-- is rolled into its summary N days after it ends (default 35, the job does it). Undo of a value whose Raw Records were folded says
-- 'folded'. Add-only; the figures of existing Metrics do not change. Lock order stays: the period's advisory lock, the
-- observation's row, the Raw Records. The functions run for the service role only; no reader is added.
--
-- Down path (by hand): restore record_value_checked and undo_value from 20270717000000, drop apply_fold, roll_up_locked_period,
-- roll_up_period, locked_periods_with_records and the columns summary_part, fold_write_id and the four settings columns.
select set_config('ziffr.demo_seed', 'on', true);

alter table raw_records add column if not exists summary_part text;
alter table raw_records add column if not exists fold_write_id bigint;
alter table raw_records drop constraint if exists raw_records_summary_part_known;
alter table raw_records add constraint raw_records_summary_part_known check (summary_part is null or summary_part in ('first', 'last', 'min', 'max', 'count', 'sum', 'exact_hi', 'exact_lo'));
create index if not exists raw_records_fold_write on raw_records (metric_id, period_start, fold_write_id) where fold_write_id is not null;
-- A Workspace's defaults and a Metric's own (null: the Workspace's, then the built-in 300 values and 35 days).
alter table workspaces add column if not exists raw_keep_newest int check (raw_keep_newest is null or raw_keep_newest between 2 and 100000);
alter table workspaces add column if not exists raw_roll_up_days int check (raw_roll_up_days is null or raw_roll_up_days between 1 and 3650);
alter table metrics add column if not exists raw_keep_newest int check (raw_keep_newest is null or raw_keep_newest between 2 and 100000);
alter table metrics add column if not exists raw_roll_up_days int check (raw_roll_up_days is null or raw_roll_up_days between 1 and 3650);

-- The fold: deletes the live Raw Records the core named (the oldest values and the old summary) and writes the new summary. The count
-- of rows deleted must be the count named, or the period changed meanwhile. Only the definer functions below call it (the demo flag is
-- raised by them).
create or replace function public.apply_fold(p_ws uuid, p_metric int, p_period date, p_fold jsonb, p_write bigint, p_source text)
returns void language plpgsql security definer set search_path = public as $$
declare v_ids bigint[]; v_n int;
begin
  select coalesce(array_agg(x::bigint), '{}') into v_ids from jsonb_array_elements_text(coalesce(p_fold->'delete_ids', '[]'::jsonb)) x;
  delete from raw_records where metric_id = p_metric and period_start = p_period and state = 'live' and id = any(v_ids);
  get diagnostics v_n = row_count;
  if v_n is distinct from coalesce(array_length(v_ids, 1), 0) then
    raise exception 'The period''s raw records changed meanwhile.' using errcode = 'ZF409';
  end if;
  insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source, summary_part, fold_write_id)
    overriding system value
    select (x->>'id')::bigint, p_ws, p_metric, p_period, (x->>'value')::numeric, x->>'value_sealed', 'live', p_source, x->>'part', p_write
      from jsonb_array_elements(coalesce(p_fold->'parts', '[]'::jsonb)) x;
end $$;
revoke all on function public.apply_fold(uuid, int, date, jsonb, bigint, text) from public, anon, authenticated, service_role;


create or replace function public.record_value_checked(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text default null, p_hold jsonb default null, p_fits boolean default false, p_raw jsonb default null
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_rej boolean; v_ws uuid; v_live int; v_max bigint; v_was text; v_rec bigint;
begin
  select coalesce(max(id), 0) into v_rec from value_recordings where metric_id = p_metric and period_start = p_period;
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

create or replace function undo_value(p_workspace uuid, p_metric int, p_period date, p_recording bigint, p_person text, p_access_key bigint)
returns jsonb
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  r value_recordings%rowtype;
  o observations%rowtype;
  h observation_history%rowtype;
  s record;
  a record;
  v_archived timestamptz;
  v_latest bigint;
  v_count int;
  v_undone bigint;
  v_closed jsonb := '[]'::jsonb;
  v_rejudge boolean := false;
  v_range record;
  v_val record;
  v_hold boolean := false;
  v_rej boolean;
  v_had boolean;
  v_was text;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select * into r from value_recordings x where x.id = p_recording and x.workspace_id = p_workspace and x.metric_id = p_metric and x.period_start = p_period for update;
  -- Another person's, and for a key another key's, is answered as one that is not there.
  if not found or r.sender_id is distinct from p_person or (p_access_key is not null and r.access_key_id is distinct from p_access_key) then
    return jsonb_build_object('refused', 'not_found');
  end if;
  if r.undone_at is not null then return jsonb_build_object('refused', 'undone'); end if;
  if exists (select 1 from value_recordings x where x.metric_id = p_metric and x.period_start = p_period and x.id > r.id) then
    return jsonb_build_object('refused', 'not_latest');
  end if;
  if r.created_at <= now() - interval '24 hours' then return jsonb_build_object('refused', 'too_late'); end if;
  if r.refusal is not null then return jsonb_build_object('refused', r.refusal); end if;
  select m.archived_at into v_archived from metrics m where m.id = p_metric and m.workspace_id = p_workspace;
  if not found then return jsonb_build_object('refused', 'not_found'); end if;
  if v_archived is not null then return jsonb_build_object('refused', 'archived'); end if;

  -- The period and its tasks are held, so no Lock and no Approval lands between these checks and the change.
  select p.state, p.approval_step, p.approval_action_id into s from period_states p where p.metric_id = p_metric and p.period_start = p_period for update;
  if s.state = 'locked' then return jsonb_build_object('refused', 'locked'); end if;
  -- Folded (spec 0110, ticket 4): a value whose Raw Records were folded into a summary, or that made the fold, cannot be taken back
  -- from the Raw Records any more; a Correction is the way. Checked before anything is changed.
  if r.raw_write_id is not null and (
       exists (select 1 from raw_records f where f.metric_id = p_metric and f.period_start = p_period and f.fold_write_id = r.raw_write_id)
    or not exists (select 1 from raw_records w where w.metric_id = p_metric and w.period_start = p_period and w.write_id = r.raw_write_id)
  ) then return jsonb_build_object('refused', 'folded'); end if;
  perform 1 from actions x where x.workspace_id = p_workspace and x.metric_id = p_metric and x.period_start = p_period
    and x.kind = 'task' and x.purpose in ('approval', 'self_check') order by x.id for update;
  if r.approved_at is not null or (s.state = 'approval' and coalesce(s.approval_step, 0) > 0) then return jsonb_build_object('refused', 'approved'); end if;
  if s.state = 'approval' and exists (select 1 from actions x where x.id = s.approval_action_id and x.status = 'closed') then
    return jsonb_build_object('refused', 'being_decided');
  end if;
  if exists (select 1 from actions x join thread_messages t on t.action_id = x.id where x.workspace_id = p_workspace and x.metric_id = p_metric
      and x.period_start = p_period and t.correction_status = 'accepted') then
    return jsonb_build_object('refused', 'corrected');
  end if;

  select * into o from observations x where x.id = r.observation_id and x.workspace_id = p_workspace and x.metric_id = p_metric and x.period_start = p_period for update;
  if not found then return jsonb_build_object('refused', 'changed'); end if;
  if o.original_value is not null or o.original_value_sealed is not null then return jsonb_build_object('refused', 'corrected'); end if;
  if o.entered_by is not null then return jsonb_build_object('refused', 'filled_in'); end if;
  select x.id into v_latest from observations x where x.metric_id = p_metric and x.period_start = p_period order by x.created_at desc, x.id desc limit 1;
  select count(*) into v_count from observations x where x.metric_id = p_metric and x.period_start = p_period;
  if v_latest is distinct from o.id or v_count <> r.value_count or o.created_at is distinct from r.value_created_at
    or (select coalesce(max(x.id), 0) from observation_history x where x.observation_id = o.id) <> r.history_mark then
    return jsonb_build_object('refused', 'changed');
  end if;
  if exists (select 1 from breakdown_rows x where x.observation_id = o.id) then return jsonb_build_object('refused', 'breakdown'); end if;

  if r.op = 'insert' then
    delete from observations where id = o.id;
  else
    select * into h from observation_history x where x.id = r.previous_history_id and x.observation_id = o.id and x.metric_id = p_metric;
    if not found then return jsonb_build_object('refused', 'changed'); end if;
    if r.op = 'overwrite' then
      update observations set value = h.value, value_sealed = h.value_sealed, submitter_id = h.submitter_id, entered_by = h.entered_by,
        source = h.source, access_key_id = r.previous_access_key_id, created_at = h.recorded_at where id = o.id;
    else
      update observations set value = h.value, value_sealed = h.value_sealed where id = o.id;
    end if;
  end if;
  -- The history trigger has just kept the undone value.
  select max(x.id) into v_undone from observation_history x where x.observation_id = o.id and x.id > r.history_mark;
  if v_undone is null then raise exception 'The undone value was not kept.'; end if;

  -- Notes said of the undone value become history; those it had replaced stand again.
  update value_notes set replaced_at = now() where workspace_id = p_workspace and metric_id = p_metric and period_start = p_period
    and observation_id = o.id and id > r.note_mark and replaced_at is null;
  update value_notes set replaced_at = null where workspace_id = p_workspace and metric_id = p_metric and id = any (r.standing_notes) and erased_at is null;

  -- The period's open Approvals and Self-checks are closed, through the one writer of an Action's state.
  for a in select x.id, x.status, x.asker_id, x.assignee_id from actions x where x.workspace_id = p_workspace and x.metric_id = p_metric
      and x.period_start = p_period and x.kind = 'task' and x.purpose in ('approval', 'self_check') and x.status <> 'closed' order by x.id loop
    if change_action_status(p_workspace, a.id, a.status, 'closed', a.asker_id, a.assignee_id) then
      v_closed := v_closed || jsonb_build_object('id', a.id, 'from', a.status);
    end if;
  end loop;

  select count(*) into v_count from observations x where x.metric_id = p_metric and x.period_start = p_period;
  if v_count = 0 then
    -- Empty again: asked for again, and what was waiting for an answer waits again.
    if r.previous_state = 'asked' then
      update period_states set state = 'asked', lock_waits = false, approval_for = null, approval_step = null, approval_action_id = null, note = null, updated_at = now()
        where metric_id = p_metric and period_start = p_period;
    else
      delete from period_states where metric_id = p_metric and period_start = p_period;
    end if;
    update prompts set answered_at = null, answered_source = null where workspace_id = p_workspace and metric_id = p_metric and period_start = p_period and id = any (r.open_prompts);
  elsif r.previous_state in ('published', 'submitted') and r.previous_state_trusted then
    update period_states set state = r.previous_state, lock_waits = r.previous_lock_waits, approval_for = r.previous_approval_for,
        approval_step = null, approval_action_id = null, note = null, updated_at = now()
      where metric_id = p_metric and period_start = p_period;
  else
    -- Not settled before: held as not approved until the Workflow has looked at the restored value again.
    update period_states set state = 'submitted', lock_waits = false, approval_for = null, approval_step = null, approval_action_id = null, note = null, updated_at = now()
      where metric_id = p_metric and period_start = p_period;
    v_rejudge := true;
    -- Allowed range (spec 0107): where the Metric has a range, the restored value is held in THIS transaction unless the
    -- database itself can see that it fits (plain bounds, plain value). A bound or value it cannot read, or one outside, holds:
    -- the core then only judges and releases, so a failure there leaves the value held, never counted.
    select m.allowed_min, m.allowed_max, m.allowed_min_sealed, m.allowed_max_sealed into v_range from metrics m where m.id = p_metric and m.workspace_id = p_workspace;
    if num_nonnulls(v_range.allowed_min, v_range.allowed_max, v_range.allowed_min_sealed, v_range.allowed_max_sealed) > 0 then
      select x.value, x.submitter_id into v_val from observations x where x.metric_id = p_metric and x.period_start = p_period order by x.created_at desc, x.id desc limit 1;
      v_hold := v_val.value is null or v_range.allowed_min_sealed is not null or v_range.allowed_max_sealed is not null
        or (v_range.allowed_min is not null and v_val.value < v_range.allowed_min) or (v_range.allowed_max is not null and v_val.value > v_range.allowed_max);
      if v_hold then
        select ps.rejected into v_rej from period_states ps where ps.metric_id = p_metric and ps.period_start = p_period;
        v_had := found;
        insert into period_states as ps (metric_id, period_start, state, so_far, lock_waits, approval_step, approval_action_id, approval_for, note, held_for_range, rejected, hold_holders, held_was, updated_at)
          values (p_metric, p_period, 'approval', false, false, 0, null, v_val.submitter_id, null, true, false, 0,
            case when v_had then jsonb_build_object('state', 'submitted', 'so_far', false, 'rejected', coalesce(v_rej, false)) else jsonb_build_object('state', null) end, now())
          on conflict (metric_id, period_start) do update set state = 'approval', so_far = false, lock_waits = false, approval_step = 0, approval_action_id = null,
            approval_for = excluded.approval_for, note = null, held_for_range = true, rejected = false, hold_holders = 0, held_was = excluded.held_was, updated_at = now();
      end if;
    end if;
  end if;

  -- Raw Records (spec 0110, ticket 3): the write this recording made is taken back in the same transaction: the Raw Records it
  -- made are voided and the ones it took out of the figure are live again, so the live Raw Records make the restored figure
  -- exactly as they made it before. The period's lock and the observation's row are held (the order every writer keeps).
  if r.raw_write_id is not null then
    v_was := current_setting('ziffr.demo_seed', true);
    perform set_config('ziffr.demo_seed', 'on', true);
    update raw_records set state = 'voided' where metric_id = p_metric and period_start = p_period and write_id = r.raw_write_id and state = 'live';
    update raw_records set state = 'live', left_at_write = null where metric_id = p_metric and period_start = p_period and left_at_write = r.raw_write_id and state in ('superseded', 'voided');
    perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  end if;
  update value_recordings set undone_at = now(), undone_history_id = v_undone where id = r.id;
  return jsonb_build_object('empty', v_count = 0, 'rejudge', v_rejudge, 'closed', v_closed);
end;
$$;

-- Roll-up at the Lock: the core has folded every live value into the period's one summary first (roll_up_period with p_locked), so the
-- summary (the count and the exact total) survives and a value that comes after an unlock still gives the exact figure. Here only the
-- Raw Records that are no longer live (superseded, voided) go; a live Raw Record stays (the summary, or the values of a fold the core
-- skipped because it would not have kept the figure exactly). Does nothing for a period that is not locked (a Lock that was undone in
-- between, or a call out of turn). The period's advisory lock first.
create or replace function public.roll_up_locked_period(p_metric int, p_period date) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_state text; v_was text; v_n bigint;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select state into v_state from period_states where metric_id = p_metric and period_start = p_period;
  if v_state is distinct from 'locked' then return 0; end if;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  delete from raw_records where metric_id = p_metric and period_start = p_period and state <> 'live';
  get diagnostics v_n = row_count;
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  return v_n;
end $$;

-- Roll-up of a period, N days after it ended (p_locked false: never locked) or at its Lock (p_locked true): every live value and the old
-- summary become the summary, as the core read them (the counts must still hold, else the period changed and the next night tries again).
-- False when the period's state is not the one the caller expects.
create or replace function public.roll_up_period(p_metric int, p_period date, p_expect_live int, p_expect_max bigint, p_fold jsonb, p_locked boolean default false) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_ws uuid; v_state text; v_live int; v_max bigint; v_was text;
begin
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select state into v_state from period_states where metric_id = p_metric and period_start = p_period;
  if coalesce(v_state = 'locked', false) is distinct from coalesce(p_locked, false) then return false; end if;
  select workspace_id into v_ws from metrics where id = p_metric;
  select count(*), coalesce(max(r.id), 0) into v_live, v_max from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live';
  if v_live is distinct from p_expect_live or v_max is distinct from p_expect_max then return false; end if;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  perform public.apply_fold(v_ws, p_metric, p_period, p_fold, 0, 'roll-up');
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  return true;
end $$;

-- The periods the nightly job looks at, oldest period first (so a run that stops early leaves the newest for the next night, and what was
-- done no longer shows): open ones that still hold live values, and locked ones (locked a day ago or more, so a Lock's own roll-up is not
-- raced) that still hold a value or a Raw Record that is not live. A page at a time after a (period, metric) cursor. Counts and ids only.
create or replace function public.rollup_candidates(p_after_metric int, p_after_period date, p_limit int)
returns table (metric_id int, period_start date, locked boolean) language sql stable security definer set search_path = public as $$
  select distinct r.metric_id, r.period_start, coalesce(ps.state = 'locked', false) as locked
    from raw_records r
    left join period_states ps on ps.metric_id = r.metric_id and ps.period_start = r.period_start
   where (r.period_start, r.metric_id) > (p_after_period, p_after_metric)
     and ((ps.state is distinct from 'locked' and r.state = 'live' and r.summary_part is null)
       or (ps.state = 'locked' and ps.updated_at < now() - interval '1 day' and (r.state <> 'live' or r.summary_part is null)))
   order by r.period_start, r.metric_id
   limit p_limit
$$;

revoke execute on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) to service_role;
revoke execute on function public.undo_value(uuid, int, date, bigint, text, bigint) from public, anon, authenticated;
grant execute on function public.undo_value(uuid, int, date, bigint, text, bigint) to service_role;
revoke all on function public.roll_up_locked_period(int, date) from public, anon, authenticated;
grant execute on function public.roll_up_locked_period(int, date) to service_role;
revoke all on function public.roll_up_period(int, date, int, bigint, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.roll_up_period(int, date, int, bigint, jsonb, boolean) to service_role;
revoke all on function public.rollup_candidates(int, date, int) from public, anon, authenticated;
grant execute on function public.rollup_candidates(int, date, int) to service_role;
