-- Raw Records, ticket 3 of spec 0110 (GLOSSARY: Raw Record, Period Figure, In-period Aggregation, Undo, Correction): taking a
-- value back (Undo) or correcting it (Correction) works on the Raw Records in the same transaction as the value, so the live
-- Raw Records keep making the Period Figure and no figure stands in for them. Add-only; the figures of existing Metrics do not change.
-- Every write notes the write it belongs to (raw_records.write_id: the id of the write's own Raw Record; value_recordings.raw_write_id),
-- and what it took out of the figure (raw_records.left_at_write). Undo voids the first and puts the second back. A Correction voids the
-- period's live Raw Records and writes one live Raw Record of the corrected figure, so it never edits a Raw Record and a locked
-- or rolled-up period (later tickets) has nothing to edit. Lock order, everywhere: the period's advisory lock, then the
-- value_recordings row, the period state, the Actions, the observation's row, last the period's Raw Records.
--
-- Down path (by hand): restore undo_value from 20270621090000 and record_value_checked from 20270716000000, drop correct_value_checked,
-- drop the three columns.
select set_config('ziffr.demo_seed', 'on', true);

alter table raw_records add column if not exists write_id bigint;
alter table raw_records add column if not exists left_at_write bigint;
alter table value_recordings add column if not exists raw_write_id bigint;
create index if not exists raw_records_write on raw_records (metric_id, period_start, write_id) where write_id is not null;
create index if not exists raw_records_left_at_write on raw_records (metric_id, period_start, left_at_write) where left_at_write is not null;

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

-- A Correction's write, in one transaction under the period's lock: the value is replaced in place (mode 'replace', only while
-- it is still as the core read it: p_expect_sealed, or p_expect_plain when it is not sealed) or recorded as a value of its own
-- ('beside'), and the period's live Raw Records are voided and one live Raw Record of the corrected figure is written. Returns the
-- number of values replaced (0: it changed meanwhile, nothing is written) or the new value's id. The Archived, calculated and condensed
-- refusals are the triggers' own and come out of the statements below. Lock order: the advisory lock, the observation's row, the Raw Records.
create or replace function public.correct_value_checked(
  p_workspace uuid, p_metric int, p_period date, p_mode text, p_id bigint, p_value numeric, p_value_sealed text,
  p_original numeric, p_original_sealed text, p_expect_sealed text, p_expect_plain text, p_clear_entered_by boolean, p_submitter text, p_raw jsonb
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_n bigint; v_was text;
begin
  if p_mode not in ('replace', 'beside') or p_raw is null then raise exception 'Not a Correction write.'; end if;
  if not exists (select 1 from metrics m where m.id = p_metric and m.workspace_id = p_workspace) then raise exception 'Not a Metric of this Workspace.'; end if;
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  if p_mode = 'replace' then
    update observations set value = p_value, value_sealed = p_value_sealed, original_value = p_original, original_value_sealed = p_original_sealed,
        entered_by = case when p_clear_entered_by then null else entered_by end
      where id = p_id and workspace_id = p_workspace and metric_id = p_metric and period_start = p_period
        and ((p_expect_sealed is not null and value_sealed = p_expect_sealed) or (p_expect_sealed is null and value = p_expect_plain::numeric));
    get diagnostics v_n = row_count;
    if v_n <> 1 then return 0; end if;
  else
    insert into observations (id, workspace_id, metric_id, period_start, value, value_sealed, submitter_id, source)
      values (p_id, p_workspace, p_metric, p_period, p_value, p_value_sealed, p_submitter, 'web_form');
    v_n := p_id;
  end if;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  update raw_records set state = 'voided', left_at_write = (p_raw->>'id')::bigint where metric_id = p_metric and period_start = p_period and state = 'live';
  insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source, write_id)
    overriding system value
    values ((p_raw->>'id')::bigint, p_workspace, p_metric, p_period, (p_raw->>'value')::numeric, p_raw->>'value_sealed', 'live', 'correction', (p_raw->>'id')::bigint);
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  return v_n;
end $$;
revoke execute on function public.correct_value_checked(uuid, int, date, text, bigint, numeric, text, numeric, text, text, text, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.correct_value_checked(uuid, int, date, text, bigint, numeric, text, numeric, text, text, text, boolean, text, jsonb) to service_role;

revoke execute on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) from public, anon, authenticated;
grant execute on function public.record_value_checked(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text, jsonb, boolean, jsonb) to service_role;
revoke execute on function public.undo_value(uuid, int, date, bigint, text, bigint) from public, anon, authenticated;
grant execute on function public.undo_value(uuid, int, date, bigint, text, bigint) to service_role;

select set_config('ziffr.demo_seed', 'off', true);
