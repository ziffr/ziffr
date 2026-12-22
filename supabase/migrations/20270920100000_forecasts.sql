-- Numbers that accept future periods (GLOSSARY: Forecast, Metric, Observation; spec 0131, ticket #3507). A Metric with
-- accepts_future takes a value for a period that has not begun. Such a value is a forecast until a real value replaces it, also once its period is over: the
-- loaders below leave it out unless the caller asks (p_with_forecasts), so no chart, Derived Metric, Total, Alert, Method,
-- Snapshot or export takes it as an actual by accident. Add-only; nothing here touches demo rows.

alter table public.metrics add column accepts_future boolean not null default false;
comment on column public.metrics.accepts_future is 'People and programs may give a value for a period not yet begun (a forecast), up to 8 periods ahead. Off by default.';

-- Set by the database whenever a value is given (a new row, or one replaced in place, which takes a new created_at), so every
-- way a value is written agrees: it was given before its period began, on the Workspace's day. A new row is one only for a
-- Metric that accepts future periods; a row replaced or put back in place is decided by the dates alone, so that an Undo
-- never turns a forecast into an actual where the setting was switched off meanwhile.
alter table public.observations add column given_ahead boolean not null default false;
comment on column public.observations.given_ahead is 'Given before its period began: a forecast, never an actual, until a real value replaces it.';

create function public.mark_given_ahead() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.given_ahead := coalesce((
    select (tg_op = 'UPDATE' or m.accepts_future) and new.period_start > (coalesce(new.created_at, now()) at time zone w.time_zone)::date
    from metrics m join workspaces w on w.id = m.workspace_id where m.id = new.metric_id), false);
  return new;
end $$;
revoke all on function public.mark_given_ahead() from public, anon, authenticated;
create trigger observations_given_ahead before insert or update of created_at on public.observations for each row execute function public.mark_given_ahead();

-- Periods whose figure was corrected or put to Approval (spec 0131): from then on a forecast of theirs is replaced only as the
-- Submission Rule says. A mark of its own, because Raw Records are folded away and a Correction may be a row of its own.
create table public.forecast_settled (
  metric_id int not null references public.metrics (id) on delete cascade,
  period_start date not null,
  primary key (metric_id, period_start)
);
alter table public.forecast_settled enable row level security;
revoke all on table public.forecast_settled from public, anon, authenticated;
grant select, insert, delete on table public.forecast_settled to service_role;

-- Marks the period wherever a Correction or an Approval is written, whichever way it came. A Correction of a period that has
-- begun is a real value, so the figure stops being a forecast with the write of that value. An Approval task is no value, and
-- an accepted proposal writes none yet (it may still be refused): neither changes a figure.
create function public.settle_forecast() returns trigger language plpgsql security definer set search_path = public as $$
declare v_metric int; v_period date;
begin
  if tg_table_name = 'thread_messages' then
    if new.correction_status is distinct from 'accepted' then return new; end if;
    select a.metric_id, a.period_start into v_metric, v_period from actions a where a.id = new.action_id;
  elsif tg_table_name = 'actions' then
    if new.purpose is distinct from 'approval' then return new; end if;
    v_metric := new.metric_id; v_period := new.period_start;
  elsif tg_table_name = 'observations' then
    if new.original_value is null and new.original_value_sealed is null then return new; end if;
    v_metric := new.metric_id; v_period := new.period_start;
  else
    if new.source is distinct from 'correction' then return new; end if;
    v_metric := new.metric_id; v_period := new.period_start;
  end if;
  if v_metric is null or v_period is null then return new; end if;
  insert into forecast_settled (metric_id, period_start) values (v_metric, v_period) on conflict do nothing;
  update observations o set given_ahead = false
    from metrics m join workspaces w on w.id = m.workspace_id
    where tg_table_name not in ('actions', 'thread_messages') and m.id = v_metric and o.metric_id = v_metric and o.period_start = v_period and o.given_ahead
      and o.period_start <= (now() at time zone w.time_zone)::date;
  return new;
end $$;
revoke all on function public.settle_forecast() from public, anon, authenticated;
create trigger thread_messages_settle_forecast after insert or update of correction_status on public.thread_messages for each row execute function public.settle_forecast();
create trigger actions_settle_forecast after insert on public.actions for each row execute function public.settle_forecast();
-- Also on insert: an imported or restored value may arrive already corrected.
create trigger observations_settle_forecast after insert or update of original_value, original_value_sealed on public.observations for each row execute function public.settle_forecast();
create trigger raw_records_settle_forecast after insert on public.raw_records for each row execute function public.settle_forecast();

-- A value given ahead (given_ahead) is no actual, also once its period is over: a real value replaces it first.
drop function public.latest_observations(uuid, integer[], date, date, boolean);
create function public.latest_observations(p_workspace uuid, p_metric_ids integer[] default null, p_from date default null, p_to date default null, p_with_held boolean default false, p_with_forecasts boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(o) order by o.metric_id, o.period_start), '[]'::jsonb)
  from (
    select distinct on (metric_id, period_start) id, metric_id, period_start, value, value_sealed, submitter_id, source, original_value, original_value_sealed, access_key_id, created_at, given_ahead as forecast
    from observations ob
    where workspace_id = p_workspace
      and (p_metric_ids is null or metric_id = any (p_metric_ids))
      and (p_from is null or period_start >= p_from)
      and (p_to is null or period_start <= p_to)
      and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
      and (p_with_forecasts or not ob.given_ahead)
    order by metric_id, period_start, created_at desc, id desc
  ) o
$$;

drop function public.recent_observations(uuid, integer, integer[], boolean);
create function public.recent_observations(p_workspace uuid, p_points integer, p_metric_ids integer[] default null, p_with_held boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(r) - 'n' order by r.metric_id, r.period_start), '[]'::jsonb)
  from (
    select l.*, row_number() over (partition by l.metric_id order by l.period_start desc) as n
    from (
      select distinct on (metric_id, period_start) id, metric_id, period_start, value, value_sealed, submitter_id, source, original_value, original_value_sealed, access_key_id, created_at
      from observations ob
      where workspace_id = p_workspace and (p_metric_ids is null or metric_id = any (p_metric_ids))
        and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
        and not ob.given_ahead
      order by metric_id, period_start, created_at desc, id desc
    ) l
  ) r
  where r.n <= greatest(p_points, 0)
$$;

drop function public.latest_breakdowns(uuid, integer[], date, date, boolean);
create function public.latest_breakdowns(p_workspace uuid, p_metric_ids integer[], p_from date default null, p_to date default null, p_with_held boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('metric_id', x.metric_id, 'period_start', x.period_start, 'rows', x.rows) order by x.metric_id, x.period_start), '[]'::jsonb)
  from (
    select distinct on (o.metric_id, o.period_start) o.metric_id, o.period_start,
      (select jsonb_agg(jsonb_build_object('id', b.id, 'label', b.label, 'value', b.value, 'value_sealed', b.value_sealed, 'parent_id', b.parent_id) order by b.position, b.id)
         from breakdown_rows b where b.observation_id = o.id and b.workspace_id = p_workspace) as rows
    from observations o
    where o.workspace_id = p_workspace and o.metric_id = any (p_metric_ids)
      and (p_from is null or o.period_start >= p_from)
      and (p_to is null or o.period_start <= p_to)
      and exists (select 1 from breakdown_rows b where b.observation_id = o.id and b.workspace_id = p_workspace)
      and (p_with_held or not exists (select 1 from period_states s where s.metric_id = o.metric_id and s.period_start = o.period_start and (s.state = 'approval' or s.rejected)))
      and not o.given_ahead
    order by o.metric_id, o.period_start, o.created_at desc, o.id desc
  ) x
$$;
revoke execute on function public.latest_breakdowns(uuid, integer[], date, date, boolean) from public, anon, authenticated;
grant execute on function public.latest_breakdowns(uuid, integer[], date, date, boolean) to service_role;
revoke execute on function public.latest_observations(uuid, integer[], date, date, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.recent_observations(uuid, integer, integer[], boolean) from public, anon, authenticated;
grant execute on function public.latest_observations(uuid, integer[], date, date, boolean, boolean) to service_role;
grant execute on function public.recent_observations(uuid, integer, integer[], boolean) to service_role;

-- A Feed's set for a period that holds a forecast (spec 0131) supersedes it, so the two are never added up.
create or replace function public.record_feed_set(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text, p_hold jsonb, p_fits boolean, p_set jsonb
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_ws uuid; v_live int; v_max bigint; v_was text; v_rec bigint; v_write bigint; v_given_at timestamptz;
begin
  if p_set is null or jsonb_typeof(p_set) <> 'object' or (p_set->>'feed_id') is null then raise exception 'Not a Feed set.'; end if;
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select coalesce(max(id), 0) into v_rec from value_recordings where metric_id = p_metric and period_start = p_period;
  select o.created_at into v_given_at from observations o where o.id = p_expect_id and o.metric_id = p_metric and o.period_start = p_period;
  v_id := public.record_value_checked(p_metric, p_period, p_op, p_new_id, p_value, p_value_sealed, p_submitter, p_source, p_access_key, p_imported, p_expect_id, p_expect_count, p_expect_value, p_expect_rows, p_rows, p_entered_by, p_hold, p_fits, null);
  select workspace_id into v_ws from metrics where id = p_metric;
  select count(*), coalesce(max(r.id), 0) into v_live, v_max from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live';
  if v_live is distinct from (p_set->>'expect_live')::int or v_max is distinct from (p_set->>'expect_max')::bigint then
    raise exception 'The period''s raw records changed meanwhile.' using errcode = 'ZF409';
  end if;
  v_write := (p_set->>'id')::bigint;
  v_was := current_setting('ziffr.demo_seed', true);
  perform set_config('ziffr.demo_seed', 'on', true);
  update raw_records set state = 'superseded', left_at_write = v_write
    where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id = p_set->>'feed_id';
  -- A forecast (spec 0131) is replaced, never added to: what was given for the period by itself, not as a Feed's set, leaves with this write.
  if coalesce((p_set->>'replace_forecast')::boolean, false) then
    update raw_records set state = 'superseded', left_at_write = v_write
      where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id is null;
  end if;
  -- The actual of a period that has begun also replaces what other Feeds gave ahead. Their marks go too, so that the next set
  -- each sends is taken even when its numbers are the ones it gave ahead.
  if coalesce((p_set->>'replace_feeds')::boolean, false) then
    delete from feed_set_marks where metric_id = p_metric and period_start = p_period and feed_id <> p_set->>'feed_id';
    update raw_records set state = 'superseded', left_at_write = v_write
      where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id <> p_set->>'feed_id';
  end if;
  -- Feed wins over other channels (spec 0110): where a person's value or Correction stands in the Feed's place and the Feed's switch is on, core asks
  -- (replace_people) for the people's live rows to be superseded by this same write, so Undo of the write brings them back with the Feed's earlier set.
  -- Only rows written by a person go: those without a Feed whose source is a way a human enters a value (the web form, which is also the self-check and
  -- a filled-in value; a Correction, written with the source 'correction'; a reply by mail, Slack, Telegram, Teams or WhatsApp). What a program sent (source 'api':
  -- an Access Key, MCP, a Connector or an Events-mode Feed) stays, as do other Feeds' sets.
  if coalesce((p_set->>'replace_people')::boolean, false) then
    update raw_records set state = 'superseded', left_at_write = v_write
      where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id is null
        and source in ('web_form', 'mail', 'slack', 'telegram', 'teams', 'whatsapp', 'correction')
        and summary_part is null and (write_id is null or write_id = id);
    -- A rolled-up summary (summary_part) or a baseline (write_id differs from its own id) carries the source of the write that made it, not of the values
    -- inside, which may come from people and programs together. Replacing it could lose a program's values, keeping it would count people's twice, so core
    -- refuses before this (period_edited_by_person); if one appeared meanwhile, the write is retried and refused then.
    if exists (select 1 from raw_records where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id is null
               and (summary_part is not null or (write_id is not null and write_id <> id))) then
      raise exception 'The period''s raw records changed meanwhile.' using errcode = 'ZF409';
    end if;
  end if;
  -- A set taken out of a period that holds only forecasts (spec 0131) leaves a forecast: no real value arrived.
  if coalesce((p_set->>'keep_forecast')::boolean, false) then
    -- The figure keeps the time it was given (the trigger marks it by that time), so a later Undo back to it restores a
    -- forecast; the recording follows, so this write can still be undone.
    update observations set created_at = v_given_at where id = v_id and metric_id = p_metric and period_start = p_period;
    update value_recordings set value_created_at = v_given_at
      where id > v_rec and metric_id = p_metric and period_start = p_period and observation_id = v_id;
  end if;
  insert into raw_records (id, workspace_id, metric_id, period_start, value, value_sealed, state, source, summary_part, write_id, feed_id, set_fingerprint)
    overriding system value
    select (x->>'id')::bigint, v_ws, p_metric, p_period, (x->>'value')::numeric, x->>'value_sealed', 'live', p_source, x->>'part', v_write, p_set->>'feed_id', p_set->>'fingerprint'
      from jsonb_array_elements(coalesce(p_set->'parts', '[]'::jsonb)) x;
  perform set_config('ziffr.demo_seed', coalesce(v_was, ''), true);
  -- The last set the Feed sent for the period, kept apart from the rows: a Correction, a person's value that supersedes the rows, or the Lock's
  -- clean-up takes the rows away, and the Feed's routine resend of the same set must not then be written again (it would count twice).
  if p_set->>'fingerprint' is null then
    delete from feed_set_marks where feed_id = p_set->>'feed_id' and metric_id = p_metric and period_start = p_period;
  else
    insert into feed_set_marks (feed_id, metric_id, period_start, fingerprint) values (p_set->>'feed_id', p_metric, p_period, p_set->>'fingerprint')
      on conflict (feed_id, metric_id, period_start) do update set fingerprint = excluded.fingerprint, updated_at = now(), edit_noticed = false;
  end if;
  update value_recordings set raw_write_id = v_write where id = (select max(x.id) from value_recordings x where x.metric_id = p_metric and x.period_start = p_period) and id > v_rec;
  return v_id;
end $$;

-- record_value as before (20270310000100), with the one exception for a forecast, checked here under the period's lock so that
-- a figure corrected or approved meanwhile is not replaced.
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
    -- A forecast is no value of the period yet: the first actual, filled in too, replaces it.
    if v_id is not null and not exists (select 1 from observations o where o.id = v_id and o.given_ahead) then
      raise exception 'The period already has a value.' using errcode = 'ZF450';
    end if;
    if v_rule not in ('reject', 'overwrite') then raise exception 'This Submission Rule combines several people''s values.' using errcode = 'ZF452'; end if;
    if p_entered_by is not distinct from p_submitter then raise exception 'A value is entered for someone else.' using errcode = 'ZF452'; end if;
    -- Never a Guest, whoever asks.
    if exists (select 1 from memberships mm join metrics mt on mt.workspace_id = mm.workspace_id where mt.id = p_metric and mm.user_id = p_entered_by and mm.role = 'guest') then
      raise exception 'A Guest cannot fill in for someone.' using errcode = 'ZF452';
    end if;
  end if;
  -- The operation follows the Metric's Submission Rule, which the core applied: a call that does not is refused. The one
  -- exception is the submitter's own value replacing a Filled-in Value for them, which replaces it under any rule.
  if (p_op = 'overwrite' and v_rule <> 'overwrite' and not (v_by is not null and p_entered_by is null and v_who is not distinct from p_submitter)
      -- A forecast (spec 0131) is replaced under any rule: once its period has begun by the first actual, whenever that
      -- comes; before, freely unless it was corrected or put to Approval.
      and not exists (select 1 from observations o join metrics m on m.id = o.metric_id join workspaces w on w.id = m.workspace_id
        where o.id = v_id and o.given_ahead and (p_period <= (now() at time zone w.time_zone)::date
          or not exists (select 1 from forecast_settled f where f.metric_id = p_metric and f.period_start = p_period))))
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

-- A forecast is not held for a Workflow's Approve step (#2785): it is no actual, nobody is asked to approve it, and the
-- actual that replaces it is held as any value is.
create or replace function public.hold_unapproved(p_metric int, p_period date) returns void language plpgsql security definer set search_path = public as $$
declare v_add boolean;
begin
  if not public.metric_needs_approval(p_metric) then return; end if;
  if (select o.given_ahead from observations o where o.metric_id = p_metric and o.period_start = p_period order by o.created_at desc, o.id desc limit 1) then return; end if;
  select coalesce(submission_rule = 'add', false) into v_add from metrics where id = p_metric;
  insert into period_states as s (metric_id, period_start, state, so_far, lock_waits, unapproved, updated_at)
    values (p_metric, p_period, 'submitted', v_add, false, true, now())
    on conflict (metric_id, period_start) do update set unapproved = true,
      so_far = case when v_add and s.state not in ('submitted', 'approval') then true else s.so_far end,
      state = case when s.state = 'approval' then s.state else 'submitted' end, updated_at = now();
end $$;

-- decide_range_hold as before (20270701090000), except for the state an approved forecast is left in.
create or replace function public.decide_range_hold(p_action int, p_by text, p_decision text, p_reject_note text default null, p_hand_back boolean default false) returns text
language plpgsql security definer set search_path = public as $$
declare a record; s record; v_latest bigint;
begin
  select metric_id, period_start, held_recording_id, held_value_mark, status, assignee_id into a from actions where id = p_action;
  if not found or a.held_recording_id is null or a.status <> 'open' or a.assignee_id <> p_by then return 'not_yours'; end if;
  perform pg_advisory_xact_lock(a.metric_id, hashtext('add_to_observation:' || a.period_start::text));
  select state, held_for_range, approval_action_id into s from period_states where metric_id = a.metric_id and period_start = a.period_start for update;
  if not found or s.state <> 'approval' or not s.held_for_range or s.approval_action_id is distinct from p_action then return 'not_waiting'; end if;
  select r.id into v_latest from value_recordings r where r.metric_id = a.metric_id and r.period_start = a.period_start and r.undone_at is null order by r.id desc limit 1;
  if v_latest is distinct from a.held_recording_id then return 'changed'; end if;
  -- The approval is tied to the VALUE the task showed: a Correction keeps the recording, so the value's own mark (the history of
  -- the period's values, read under this lock) must be the one the task was made at. A task with no mark never decides.
  if a.held_value_mark is distinct from public.range_value_mark(a.metric_id, a.period_start) then return 'changed'; end if;
  if p_decision = 'approve' then
    update value_recordings set approved_at = now() where metric_id = a.metric_id and period_start = a.period_start and undone_at is null and sender_id <> p_by;
    -- Where the Metric has a Workflow, the range approval alone must not publish: the period stays waiting (state approval, no
    -- longer held for the range) and the Workflow's own check and Approvers judge the value next (p_hand_back).
    update period_states set state = case when p_hand_back then 'approval'
        -- A forecast (spec 0131) is not published: the approval ends its hold, in this same step, so no newer state is overwritten.
        when (select o.given_ahead from observations o where o.metric_id = a.metric_id and o.period_start = a.period_start order by o.created_at desc, o.id desc limit 1) then 'submitted'
        else 'published' end, held_for_range = false, approval_step = null, approval_action_id = null, note = null, lock_waits = false,
      outside_approved_by = p_by, outside_approved_at = now(), outside_approved_recording_id = v_latest, updated_at = now()
      where metric_id = a.metric_id and period_start = a.period_start;
    return 'approved';
  elsif p_decision = 'reject' then
    update period_states set state = 'submitted', rejected = true, approval_step = null, approval_action_id = null, note = p_reject_note, updated_at = now()
      where metric_id = a.metric_id and period_start = a.period_start;
    return 'rejected';
  end if;
  raise exception 'Unknown decision %', p_decision;
end $$;
