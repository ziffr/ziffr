-- A sender can undo their latest value (spec 0077, ticket #1521; GLOSSARY: Undo, Superseded Value). Add-only.
-- Every value recorded through record_value leaves a row saying how to put the period back, in the same transaction.
-- The row holds no value and no words: the value before is the observation_history row it points at (sealed there for
-- the same observation, so copying it back needs no key), so nothing new is sealed.
create table value_recordings (
  id bigserial primary key,
  workspace_id uuid not null references workspaces(id) on delete cascade,
  metric_id int not null references metrics(id) on delete cascade,
  period_start date not null,
  -- No foreign key: undoing a first value deletes it, and the recording stays as the record of that.
  observation_id bigint not null,
  op text not null check (op in ('insert', 'overwrite', 'add')),
  sender_id text not null references profiles(id) on delete cascade,
  access_key_id bigint,
  previous_access_key_id bigint,
  -- Why this one can never be undone; null when it may.
  refusal text check (refusal in ('filled_in', 'imported', 'breakdown', 'unchanged')),
  previous_history_id bigint references observation_history(id) on delete cascade,
  -- The observation as this recording left it: anything that changes it afterwards moves one of these.
  history_mark bigint not null,
  value_count int not null,
  value_created_at timestamptz not null,
  -- The period's state before.
  previous_state text,
  previous_state_trusted boolean not null default false,
  previous_lock_waits boolean not null default false,
  previous_approval_for text,
  standing_notes bigint[] not null default '{}',
  note_mark bigint not null default 0,
  open_prompts int[] not null default '{}',
  -- Set when somebody else gives an Approval for the period after this value arrived.
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  undone_at timestamptz,
  -- The undone value in the history.
  undone_history_id bigint references observation_history(id) on delete cascade
);
create index value_recordings_period on value_recordings (metric_id, period_start, id);
create index value_recordings_workspace on value_recordings (workspace_id);
create index value_recordings_sender on value_recordings (sender_id, created_at);
create index value_recordings_previous on value_recordings (previous_history_id) where previous_history_id is not null;
create index value_recordings_undone on value_recordings (undone_history_id) where undone_history_id is not null;

alter table value_recordings enable row level security;
revoke all on table value_recordings from public, anon, authenticated;
select attach_demo_guard('value_recordings');
insert into demo_closed_tables (table_name, reason) values ('value_recordings', 'What Undo needs to put a value back; the demo offers no Undo')
  on conflict (table_name) do nothing;

-- When a period's state was last written, by the database's clock: compared with when a value arrived.
alter table period_states add column state_written_at timestamptz;
create function stamp_period_state() returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(current_setting('ziffr.sealing_values', true), '') <> 'on' then new.state_written_at := now(); end if;
  return new;
end $$;
revoke all on function stamp_period_state() from public, anon, authenticated;
create trigger period_states_written before insert or update on period_states for each row execute function stamp_period_state();

-- record_value as before (20270123200000), now also writing the recording.
create or replace function record_value(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text default null
) returns bigint
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_rule text;
  v_id bigint;
  v_plain numeric;
  v_sealed text;
  v_by text;
  v_who text;
  v_count int;
  v_rows int;
  e jsonb;
  v_n int;
  -- What undo_value needs to put the period back (ticket #1521), read before the change.
  v_ws uuid;
  v_before bigint;
  v_old_key bigint;
  v_old_at timestamptz;
  v_old_rows int;
  v_mark_before bigint;
  v_mark bigint;
  v_state text;
  v_state_waits boolean;
  v_state_for text;
  v_state_trusted boolean;
  v_notes bigint[];
  v_note_mark bigint;
  v_prompts int[];
  v_refusal text;
begin
  if p_op not in ('insert', 'overwrite', 'add') then raise exception 'Unknown operation %', p_op; end if;
  select m.submission_rule, m.workspace_id into v_rule, v_ws from metrics m where m.id = p_metric;
  if v_rule is null then raise exception 'Unknown Metric'; end if;
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  -- The latest value is locked as a row too: writers that do not take the advisory lock (a Correction accepted, a value
  -- corrected by its submitter) wait for this one, and the updates below hold only if the value is still as read.
  select o.id, o.value, o.value_sealed, o.entered_by, o.submitter_id into v_id, v_plain, v_sealed, v_by, v_who from observations o
    where o.metric_id = p_metric and o.period_start = p_period order by o.created_at desc, o.id desc limit 1 for update;
  select count(*) into v_count from observations o where o.metric_id = p_metric and o.period_start = p_period;
  if v_id is distinct from p_expect_id or v_count is distinct from p_expect_count then raise exception 'The period changed meanwhile.' using errcode = 'ZF409'; end if;
  if p_entered_by is not null then
    -- Someone else's value is entered once, for a period with none, under a rule that keeps one value per period.
    if v_id is not null then raise exception 'The period already has a value.' using errcode = 'ZF450'; end if;
    if v_rule not in ('reject', 'overwrite') then raise exception 'This Submission Rule combines several people''s values.' using errcode = 'ZF452'; end if;
    if p_entered_by is not distinct from p_submitter then raise exception 'A value is entered for someone else.' using errcode = 'ZF452'; end if;
    -- Never a Guest, whoever asks.
    if exists (select 1 from memberships mm join metrics mt on mt.workspace_id = mm.workspace_id where mt.id = p_metric and mm.user_id = p_entered_by and mm.role = 'guest') then
      raise exception 'A Guest cannot fill in for someone.' using errcode = 'ZF452';
    end if;
  end if;
  -- The operation follows the Metric's Submission Rule, which the core applied: a call that does not is refused. The one
  -- exception is the submitter's own value replacing a Filled-in Value for them, which replaces it under any rule.
  if (p_op = 'overwrite' and v_rule <> 'overwrite' and not (v_by is not null and p_entered_by is null and v_who is not distinct from p_submitter))
    or (p_op = 'add' and v_rule <> 'add') or (p_op = 'insert' and v_id is not null and v_rule <> 'keep_both')
    or (p_op <> 'insert' and v_id is null) then
    raise exception 'The operation does not follow the Submission Rule.';
  end if;
  if p_op in ('overwrite', 'add') then
    -- Sealed values are compared as stored; a plain one as a double, which is what the core read it as.
    if not (case when v_sealed is not null then v_sealed = p_expect_value else same_plain_number(v_plain, p_expect_value) end) then
      raise exception 'The value changed meanwhile.' using errcode = 'ZF409';
    end if;
  end if;
  if p_op = 'add' and p_expect_rows is not null then
    select count(*) into v_rows from breakdown_rows r where r.observation_id = v_id;
    if v_rows <> p_expect_rows then raise exception 'The rows changed meanwhile.' using errcode = 'ZF409'; end if;
  end if;

  v_before := v_id;
  select o.access_key_id, o.created_at into v_old_key, v_old_at from observations o where o.id = v_before;
  select count(*) into v_old_rows from breakdown_rows r where r.observation_id = v_before;
  select coalesce(max(h.id), 0) into v_mark_before from observation_history h where h.observation_id = v_before;
  -- The state is believed only when it was written after the value that was there then.
  select s.state, s.lock_waits, s.approval_for,
      coalesce(s.state_written_at, s.updated_at) >= coalesce(
        (select max(r.created_at) from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is null), v_old_at)
    into v_state, v_state_waits, v_state_for, v_state_trusted
    from period_states s where s.metric_id = p_metric and s.period_start = p_period;
  select coalesce(array_agg(n.id), '{}') into v_notes from value_notes n where n.metric_id = p_metric and n.observation_id = v_before and n.replaced_at is null;
  select coalesce(max(n.id), 0) into v_note_mark from value_notes n where n.metric_id = p_metric and n.period_start = p_period;
  select coalesce(array_agg(q.id), '{}') into v_prompts from prompts q where q.metric_id = p_metric and q.period_start = p_period and q.answered_at is null;

  if p_op = 'insert' then
    insert into observations (id, metric_id, period_start, value, value_sealed, submitter_id, entered_by, source, access_key_id, imported)
      values (p_new_id, p_metric, p_period, p_value, p_value_sealed, p_submitter, p_entered_by, p_source, p_access_key, v_id is null and coalesce(p_imported, false));
    v_id := p_new_id;
  elsif p_op = 'overwrite' then
    update observations set value = p_value, value_sealed = p_value_sealed, submitter_id = p_submitter, entered_by = p_entered_by, source = p_source, access_key_id = p_access_key, created_at = now()
      where id = v_id and value is not distinct from v_plain and value_sealed is not distinct from v_sealed;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'The value changed meanwhile.' using errcode = 'ZF409'; end if;
    delete from breakdown_rows where observation_id = v_id;
  else
    update observations set value = p_value, value_sealed = p_value_sealed
      where id = v_id and value is not distinct from v_plain and value_sealed is not distinct from v_sealed;
    get diagnostics v_n = row_count;
    if v_n <> 1 then raise exception 'The value changed meanwhile.' using errcode = 'ZF409'; end if;
  end if;

  for e in select x from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) with ordinality as t(x, n) order by n loop
    if e->>'op' = 'update' then
      update breakdown_rows set value = (e->>'value')::numeric, value_sealed = e->>'value_sealed'
        where id = (e->>'id')::bigint and observation_id = v_id
          and case when value_sealed is not null then value_sealed = e->>'expect' else same_plain_number(value, e->>'expect') end;
      get diagnostics v_n = row_count;
      if v_n <> 1 then raise exception 'A row changed meanwhile.' using errcode = 'ZF409'; end if;
    else
      insert into breakdown_rows (id, observation_id, label, label_index, value, value_sealed, position, parent_id)
        select (e->>'id')::bigint, v_id, e->>'label', e->>'index', (e->>'value')::numeric, e->>'value_sealed', coalesce(max(r.position) + 1, 0), (e->>'parent')::bigint
        from breakdown_rows r where r.observation_id = v_id;
    end if;
  end loop;

  -- The recording, in the same transaction as the value. None for the demo, which offers no Undo.
  if v_ws <> 'd3e00000-0000-4000-8000-000000000001' and p_submitter is not null then
    select coalesce(max(h.id), 0) into v_mark from observation_history h where h.observation_id = v_id;
    select count(*) into v_count from observations o where o.metric_id = p_metric and o.period_start = p_period;
    v_refusal := case
      when p_entered_by is not null or (p_op <> 'insert' and v_by is not null) then 'filled_in'
      when coalesce(p_imported, false) then 'imported'
      when jsonb_array_length(coalesce(p_rows, '[]'::jsonb)) > 0 or (p_op <> 'insert' and v_old_rows > 0) then 'breakdown'
      when p_op <> 'insert' and v_mark <= v_mark_before then 'unchanged'
    end;
    -- Only an undone one is part of the history; the others have served their purpose after a day.
    delete from value_recordings r where r.metric_id = p_metric and r.period_start = p_period and r.undone_at is null and r.created_at < now() - interval '25 hours';
    insert into value_recordings (workspace_id, metric_id, period_start, observation_id, op, sender_id, access_key_id, previous_access_key_id, refusal,
        previous_history_id, history_mark, value_count, value_created_at, previous_state, previous_state_trusted, previous_lock_waits, previous_approval_for,
        standing_notes, note_mark, open_prompts)
      select v_ws, p_metric, p_period, v_id, p_op, p_submitter, p_access_key, case when p_op <> 'insert' then v_old_key end, v_refusal,
        case when p_op <> 'insert' and v_mark > v_mark_before then v_mark end, v_mark, v_count, o.created_at, v_state, coalesce(v_state_trusted, false),
        coalesce(v_state_waits, false), v_state_for, case when p_op = 'insert' then '{}'::bigint[] else v_notes end, v_note_mark, v_prompts
      from observations o where o.id = v_id;
  end if;
  return v_id;
end;
$$;
revoke execute on function record_value(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text) from public, anon, authenticated;
grant execute on function record_value(int, date, text, bigint, numeric, text, text, text, bigint, boolean, bigint, int, text, int, jsonb, text) to service_role;

-- Takes back one recording, or answers why not, in one transaction under the lock record_value takes: a value arriving
-- at the same moment either comes first (and this refuses) or waits (and is applied to the restored value). It names the
-- recording, so two presses never undo two values.
create function undo_value(p_workspace uuid, p_metric int, p_period date, p_recording bigint, p_person text, p_access_key bigint)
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
  end if;

  update value_recordings set undone_at = now(), undone_history_id = v_undone where id = r.id;
  return jsonb_build_object('empty', v_count = 0, 'rejudge', v_rejudge, 'closed', v_closed);
end;
$$;
revoke execute on function undo_value(uuid, int, date, bigint, text, bigint) from public, anon, authenticated;
grant execute on function undo_value(uuid, int, date, bigint, text, bigint) to service_role;

-- merge_contact and former_person_ids as before (20270213100000), now also for who sent a value.
create or replace function merge_contact(ws uuid, contact text, person text) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from contacts where workspace_id = ws and person_id = contact) then
    raise exception 'not a contact of this workspace';
  end if;
  update tokens set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update tokens set stand_in_id = person where workspace_id = ws and stand_in_id = contact;
  update tokens set stands_in_for = person where workspace_id = ws and stands_in_for = contact;
  -- Neither direction may leave a value entered by the person it is for (the check on entered_by).
  update observations set entered_by = null where workspace_id = ws and entered_by = person and submitter_id = contact;
  update observations set entered_by = null where workspace_id = ws and entered_by = contact and submitter_id = person;
  update observations set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update observations set entered_by = person where workspace_id = ws and entered_by = contact;
  update observation_history set entered_by = null where workspace_id = ws and entered_by = person and submitter_id = contact;
  update observation_history set entered_by = null where workspace_id = ws and entered_by = contact and submitter_id = person;
  update observation_history set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update observation_history set entered_by = person where workspace_id = ws and entered_by = contact;
  update prompts set submitter_id = person where workspace_id = ws and submitter_id = contact;
  update prompts set stands_in_for = person where workspace_id = ws and stands_in_for = contact;
  update intake_log set sender_id = person where workspace_id = ws and sender_id = contact;
  update deliveries set recipient_id = person where workspace_id = ws and recipient_id = contact;
  update deliveries set sender_id = person where workspace_id = ws and sender_id = contact;
  update actions set asker_id = person where workspace_id = ws and asker_id = contact;
  update actions set assignee_id = person where workspace_id = ws and assignee_id = contact;
  update thread_messages set author_id = person where workspace_id = ws and author_id = contact;
  update value_notes set author_id = person where workspace_id = ws and author_id = contact;
  update value_recordings set sender_id = person where workspace_id = ws and sender_id = contact;
  update value_recordings set previous_approval_for = person where workspace_id = ws and previous_approval_for = contact;
  delete from contacts where workspace_id = ws and person_id = contact;
end $$;
revoke all on function merge_contact(uuid, text, text) from public, anon, authenticated;
grant execute on function merge_contact(uuid, text, text) to service_role;

-- Someone who only wrote notes is a former person too, so that their name is hidden where names are.
create or replace function former_person_ids(ws uuid) returns table (person_id text)
language sql
stable
security definer
set search_path = public
as $$
  select distinct p from (
    select submitter_id as p from observations where workspace_id = ws
    union all select entered_by from observations where workspace_id = ws
    union all select submitter_id from observation_history where workspace_id = ws
    union all select entered_by from observation_history where workspace_id = ws
    union all select author_id from thread_messages where workspace_id = ws
    union all select author_id from versions where workspace_id = ws
    union all select asker_id from actions where workspace_id = ws
    union all select assignee_id from actions where workspace_id = ws
    union all select sender_id from intake_log where workspace_id = ws
    union all select submitter_id from tokens where workspace_id = ws
    union all select stand_in_id from tokens where workspace_id = ws
    union all select taken_by from dashboard_snapshots where workspace_id = ws
    union all select shown_by from dashboard_snapshots where workspace_id = ws
    union all select author_id from value_notes where workspace_id = ws
    union all select sender_id from value_recordings where workspace_id = ws
  ) s
  where p is not null
    and not exists (select 1 from memberships m where m.workspace_id = ws and m.user_id = s.p)
    -- A Feed is a person without a membership, not someone who left: its name is no secret and hiding it would blank ordinary words.
    and not exists (select 1 from feeds f where f.person_id = s.p)
$$;
revoke all on function former_person_ids(uuid) from public, anon, authenticated;
grant execute on function former_person_ids(uuid) to service_role;
