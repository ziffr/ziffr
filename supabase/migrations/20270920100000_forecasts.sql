-- Numbers that accept future periods (GLOSSARY: Forecast, Metric, Observation; spec 0131, ticket #3507). A Metric with
-- accepts_future takes a value for a period that has not begun. Such a value is a forecast until its period is over: the
-- loaders below leave it out unless the caller asks (p_with_forecasts), so no chart, Derived Metric, Total, Alert, Method,
-- Snapshot or export takes it as an actual by accident. Add-only; nothing here touches demo rows.

alter table public.metrics add column accepts_future boolean not null default false;
comment on column public.metrics.accepts_future is 'People and programs may give a value for a period not yet begun (a forecast), up to 8 periods ahead. Off by default.';

-- Set by the database whenever a value is given (a new row, or one replaced in place, which takes a new created_at), so every
-- way a value is written agrees: it was given before its period began, on the Workspace's day, for a Metric that accepts
-- future periods. An Undo that brings a forecast back stays one even where the setting was switched off meanwhile.
alter table public.observations add column given_ahead boolean not null default false;
comment on column public.observations.given_ahead is 'Given before its period began: a forecast until the period is over.';

create function public.mark_given_ahead() returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.given_ahead := coalesce((
    select (m.accepts_future or (tg_op = 'UPDATE' and old.given_ahead)) and new.period_start > (coalesce(new.created_at, now()) at time zone w.time_zone)::date
    from metrics m join workspaces w on w.id = m.workspace_id where m.id = new.metric_id), false);
  return new;
end $$;
revoke all on function public.mark_given_ahead() from public, anon, authenticated;
create trigger observations_given_ahead before insert or update of created_at on public.observations for each row execute function public.mark_given_ahead();

-- Whether a value is a forecast now: given ahead, and its period is not over on the Workspace's day.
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

-- Marks the period wherever a Correction or an Approval is written, whichever way it came. A period that has begun also stops
-- being a forecast at once; a later one stays marked as a forecast, since it is no actual yet.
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
    where m.id = v_metric and o.metric_id = v_metric and o.period_start = v_period and o.given_ahead
      and o.period_start <= (now() at time zone w.time_zone)::date;
  return new;
end $$;
revoke all on function public.settle_forecast() from public, anon, authenticated;
create trigger thread_messages_settle_forecast after insert or update of correction_status on public.thread_messages for each row execute function public.settle_forecast();
create trigger actions_settle_forecast after insert on public.actions for each row execute function public.settle_forecast();
-- Also on insert: an imported or restored value may arrive already corrected.
create trigger observations_settle_forecast after insert or update of original_value, original_value_sealed on public.observations for each row execute function public.settle_forecast();
create trigger raw_records_settle_forecast after insert on public.raw_records for each row execute function public.settle_forecast();

create function public.is_forecast(p_metric integer, p_period date, p_ahead boolean) returns boolean language sql stable set search_path = public as $$
  select p_ahead and exists (
    select 1 from metrics m join workspaces w on w.id = m.workspace_id
    where m.id = p_metric
      and (p_period + case m.period when 'day' then interval '1 day' when 'week' then interval '7 days' when 'month' then interval '1 month'
        when 'quarter' then interval '3 months' else interval '1 year' end)::date > (now() at time zone w.time_zone)::date)
$$;
revoke execute on function public.is_forecast(integer, date, boolean) from public, anon, authenticated;
grant execute on function public.is_forecast(integer, date, boolean) to service_role;

drop function public.latest_observations(uuid, integer[], date, date, boolean);
create function public.latest_observations(p_workspace uuid, p_metric_ids integer[] default null, p_from date default null, p_to date default null, p_with_held boolean default false, p_with_forecasts boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select coalesce(jsonb_agg(to_jsonb(o) order by o.metric_id, o.period_start), '[]'::jsonb)
  from (
    select distinct on (metric_id, period_start) id, metric_id, period_start, value, value_sealed, submitter_id, source, original_value, original_value_sealed, access_key_id, created_at, (given_ahead and is_forecast(metric_id, period_start, given_ahead)) as forecast
    from observations ob
    where workspace_id = p_workspace
      and (p_metric_ids is null or metric_id = any (p_metric_ids))
      and (p_from is null or period_start >= p_from)
      and (p_to is null or period_start <= p_to)
      and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
      and (p_with_forecasts or not (ob.given_ahead and is_forecast(ob.metric_id, ob.period_start, ob.given_ahead)))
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
        and not (ob.given_ahead and is_forecast(ob.metric_id, ob.period_start, ob.given_ahead))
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
      and not (o.given_ahead and is_forecast(o.metric_id, o.period_start, o.given_ahead))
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
declare v_id bigint; v_ws uuid; v_live int; v_max bigint; v_was text; v_rec bigint; v_write bigint;
begin
  if p_set is null or jsonb_typeof(p_set) <> 'object' or (p_set->>'feed_id') is null then raise exception 'Not a Feed set.'; end if;
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select coalesce(max(id), 0) into v_rec from value_recordings where metric_id = p_metric and period_start = p_period;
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
