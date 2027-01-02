-- A value sent from a Spreadsheet Source says so (GLOSSARY: Spreadsheet Source; spec 0147). New ones are stored with the
-- source 'spreadsheet'. Those recorded before this migration were stored as 'web_form' and are not rewritten: whoever
-- names where a value came from asks value_source, which derives it.
-- SECURITY (AGENTS.md rule 3): the answer is the word 'spreadsheet' only, never which file, nor its name.

-- A value counts as sent from a spreadsheet when it was stored as typed, before this migration, by a person who by then
-- had a Spreadsheet Source with a place for that Metric. Values stored later are taken at their word.
do $do$ begin
  execute format($f$
    create function public.value_source_of(p_source text, p_submitter text, p_metric bigint, p_at timestamptz) returns text
    language sql stable set search_path = public as $body$
      select case when p_source = 'web_form' and p_at < %L::timestamptz and exists (
          select 1 from spreadsheet_sources s join spreadsheet_places p on p.source_id = s.id
          where p.metric_id = p_metric and s.person_id = p_submitter and s.created_at <= p_at)
        then 'spreadsheet' else p_source end
    $body$
  $f$, now());
end $do$;

-- Computed fields: selected as "value_source" beside a value's own columns.
create function public.value_source(o public.observations) returns text language sql stable set search_path = public as
$$ select public.value_source_of(o.source, o.submitter_id, o.metric_id, o.created_at) $$;
create function public.value_source(h public.observation_history) returns text language sql stable set search_path = public as
$$ select public.value_source_of(h.source, h.submitter_id, h.metric_id, h.recorded_at) $$;

revoke all on function public.value_source_of(text, text, bigint, timestamptz), public.value_source(public.observations), public.value_source(public.observation_history) from public, anon, authenticated;
grant execute on function public.value_source_of(text, text, bigint, timestamptz), public.value_source(public.observations), public.value_source(public.observation_history) to service_role;

-- The values a page draws (20271225100100), answering where each came from in place of the stored word.
create or replace function public.latest_observation_rows(p_workspace uuid, p_metric_ids integer[] default null, p_from date default null, p_to date default null, p_with_held boolean default false)
returns json language sql stable set search_path = public as $$
  select coalesce(json_agg(json_build_array(o.id, o.metric_id, o.period_start, o.value, o.value_sealed, o.submitter_id, public.value_source_of(o.source, o.submitter_id, o.metric_id, o.created_at), o.original_value, o.original_value_sealed, o.access_key_id, o.created_at) order by o.metric_id, o.period_start), '[]'::json)
  from (
    select distinct on (metric_id, period_start) id, metric_id, period_start, value, value_sealed, submitter_id, source, original_value, original_value_sealed, access_key_id, created_at
    from observations ob
    where workspace_id = p_workspace
      and metric_id = any (coalesce(p_metric_ids, (select array_agg(m.id) from metrics m where m.workspace_id = p_workspace)))
      and (p_from is null or period_start >= p_from)
      and (p_to is null or period_start <= p_to)
      and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
    order by metric_id, period_start, created_at desc, id desc
  ) o
$$;

create or replace function public.recent_observation_rows(p_workspace uuid, p_points integer, p_metric_ids integer[] default null, p_with_held boolean default false)
returns json language sql stable set search_path = public as $$
  select coalesce(json_agg(json_build_array(r.id, r.metric_id, r.period_start, r.value, r.value_sealed, r.submitter_id, public.value_source_of(r.source, r.submitter_id, r.metric_id, r.created_at), r.original_value, r.original_value_sealed, r.access_key_id, r.created_at) order by r.metric_id, r.period_start), '[]'::json)
  from metrics m
  cross join lateral (
    select distinct on (ob.period_start) ob.*
    from observations ob
    where ob.workspace_id = p_workspace and ob.metric_id = m.id
      and (p_with_held or not exists (select 1 from period_states s where s.metric_id = ob.metric_id and s.period_start = ob.period_start and (s.state = 'approval' or s.rejected)))
    order by ob.period_start desc, ob.created_at desc, ob.id desc
    limit greatest(p_points, 0)
  ) r
  where m.workspace_id = p_workspace and (p_metric_ids is null or m.id = any (p_metric_ids))
$$;

-- A value from a spreadsheet is a person's, as one typed by hand: a Feed that wins replaces it, and the usage figures
-- count it with the web form.
create or replace function public.record_feed_set(
  p_metric int, p_period date, p_op text, p_new_id bigint, p_value numeric, p_value_sealed text, p_submitter text, p_source text,
  p_access_key bigint, p_imported boolean, p_expect_id bigint, p_expect_count int, p_expect_value text, p_expect_rows int, p_rows jsonb,
  p_entered_by text, p_hold jsonb, p_fits boolean, p_set jsonb
) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_ws uuid; v_live int; v_max bigint; v_was text; v_rec bigint; v_write bigint; v_rule text; v_replace boolean;
begin
  if p_set is null or jsonb_typeof(p_set) <> 'object' or (p_set->>'feed_id') is null then raise exception 'Not a Feed set.'; end if;
  perform pg_advisory_xact_lock(p_metric, hashtext('add_to_observation:' || p_period::text));
  select coalesce(max(id), 0) into v_rec from value_recordings where metric_id = p_metric and period_start = p_period;
  -- A set replaces what this Feed wrote itself under every Submission Rule (spec 0110). record_value allows an overwrite under another rule than "Last"
  -- only with the flag set here, and it is set only where nothing of anyone else is in the figure: under "add up" and "no second value" every live Raw
  -- Record of the period is this Feed's own; under "keep both" the value overwritten is the one this Feed wrote, shown by its live Raw Records too: a
  -- Correction keeps the value's submitter, so that alone does not say the value is still the Feed's. A person's or another Feed's values are never
  -- superseded by replace_people under these rules.
  select submission_rule into v_rule from metrics where id = p_metric;
  if v_rule is distinct from 'overwrite' and coalesce((p_set->>'replace_people')::boolean, false) then
    raise exception 'A Feed wins over people only under Last.';
  end if;
  v_replace := p_op = 'overwrite' and case
    when v_rule = 'keep_both' then
      (select o.submitter_id from observations o where o.metric_id = p_metric and o.period_start = p_period order by o.created_at desc, o.id desc limit 1) is not distinct from p_submitter
      and exists (select 1 from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live' and r.feed_id = p_set->>'feed_id')
    else
      exists (select 1 from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live' and r.feed_id = p_set->>'feed_id')
      and not exists (select 1 from raw_records r where r.metric_id = p_metric and r.period_start = p_period and r.state = 'live' and r.feed_id is distinct from p_set->>'feed_id')
  end;
  perform set_config('ziffr.feed_set_replace', case when v_replace then 'on' else '' end, true);
  v_id := public.record_value_checked(p_metric, p_period, p_op, p_new_id, p_value, p_value_sealed, p_submitter, p_source, p_access_key, p_imported, p_expect_id, p_expect_count, p_expect_value, p_expect_rows, p_rows, p_entered_by, p_hold, p_fits, null);
  perform set_config('ziffr.feed_set_replace', '', true);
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
  -- Feed wins over other channels (spec 0110): where a person's value or Correction stands in the Feed's place and the Feed's switch is on, core asks
  -- (replace_people) for the people's live rows to be superseded by this same write, so Undo of the write brings them back with the Feed's earlier set.
  -- Only rows written by a person go: those without a Feed whose source is a way a human enters a value (the web form, which is also the self-check and
  -- a filled-in value; a Correction, written with the source 'correction'; a reply by mail, Slack, Telegram, Teams or WhatsApp). What a program sent (source 'api':
  -- an Access Key, MCP, a Connector or an Events-mode Feed) stays, as do other Feeds' sets.
  if coalesce((p_set->>'replace_people')::boolean, false) then
    update raw_records set state = 'superseded', left_at_write = v_write
      where metric_id = p_metric and period_start = p_period and state = 'live' and feed_id is null
        and source in ('web_form', 'spreadsheet', 'mail', 'slack', 'telegram', 'teams', 'whatsapp', 'correction')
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

create or replace function workspace_usage_values(p_workspace uuid, p_metrics bigint[], p_from date, p_to date)
returns table (day date, way text, n bigint)
language sql stable security definer set search_path = public, pg_temp as $$
  select (o.created_at at time zone 'utc')::date as day,
    case o.source when 'web_form' then 'web' when 'spreadsheet' then 'web' when 'mail' then 'email' when 'slack' then 'slack' when 'telegram' then 'telegram'
      when 'api' then case when k.feed_id is not null then 'feed' when k.kind = 'assistant' then 'mcp' else 'api' end
      else 'other' end as way,
    count(*) as n
  from observations o left join access_keys k on k.id = o.access_key_id
  where o.workspace_id = p_workspace and o.metric_id = any (p_metrics)
    and o.created_at >= p_from::timestamp at time zone 'utc' and o.created_at < (p_to + 1)::timestamp at time zone 'utc'
  group by 1, 2
$$;

-- The Installation's usage totals count it with the web form too. Patched in place, as 20270208090000 did to leave
-- Practice Workspaces out: a fresh copy of an older definition would drop that.
do $$
declare
  body text;
  was constant text := 'when ''web_form'' then ''web'' when ''mail'' then ''email''';
begin
  select pg_get_functiondef('usage_rollup_day(date, uuid, boolean)'::regprocedure) into body;
  if position(was in body) = 0 then raise exception 'usage_rollup_day has changed: count ''spreadsheet'' as ''web'' in it by hand'; end if;
  execute replace(body, was, 'when ''web_form'' then ''web'' when ''spreadsheet'' then ''web'' when ''mail'' then ''email''');
end $$;
